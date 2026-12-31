package fr.zepr.fb.infrastructure.adapter.in.http;

import fr.zepr.fb.infrastructure.adapter.in.http.ContentNegotiation.EncodingVariant;
import fr.zepr.fb.infrastructure.adapter.in.http.ContentNegotiation.ImageVariant;
import io.micronaut.http.HttpHeaders;
import io.micronaut.http.HttpMethod;
import io.micronaut.http.HttpRequest;
import io.micronaut.http.HttpResponse;
import io.micronaut.http.MediaType;
import io.micronaut.http.MutableHttpResponse;
import io.micronaut.http.annotation.Filter;
import io.micronaut.http.filter.HttpServerFilter;
import io.micronaut.http.filter.ServerFilterChain;
import io.micronaut.http.filter.ServerFilterPhase;
import io.micronaut.http.server.types.files.StreamedFile;
import io.micronaut.web.router.resource.StaticResourceResolver;
import org.reactivestreams.Publisher;
import reactor.core.publisher.Mono;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLConnection;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Sert les ressources statiques avec négociation de contenu transparente :
 * <ul>
 *     <li>Images ({@code .png}, {@code .jpg}, {@code .jpeg}) : {@code avif} &gt; {@code webp} &gt; original
 *         selon {@code Accept} (avec {@code Vary: Accept}).</li>
 *     <li>Ressources compressibles ({@code .html}, {@code .js}, {@code .css}, ...) : {@code br} &gt; {@code gzip} &gt; identité
 *         selon {@code Accept-Encoding} (avec {@code Vary: Accept-Encoding}).</li>
 * </ul>
 * Gère également {@code ETag} distinct par variante, {@code 304 Not Modified}, {@code Cache-Control}
 * et les requêtes {@code HEAD}.
 */
@Filter(Filter.MATCH_ALL_PATTERN)
public class StaticResourceNegotiationFilter implements HttpServerFilter {

    private static final String CACHE_IMMUTABLE = "public, max-age=31536000, immutable";
    private static final String CACHE_INDEX = "no-cache";
    private static final String CACHE_DEFAULT = "public, max-age=86400";

    private static final Set<String> COMPRESSIBLE_EXTS = Set.of(
            ".html", ".js", ".mjs", ".css", ".svg", ".json", ".xml", ".txt", ".wasm"
    );

    private static final Set<String> NEGOTIABLE_IMAGE_EXTS = Set.of(
            ".png", ".jpg", ".jpeg"
    );

    private static final Map<String, String> MEDIA_TYPES = Map.ofEntries(
            Map.entry(".html", "text/html; charset=utf-8"),
            Map.entry(".js", "text/javascript; charset=utf-8"),
            Map.entry(".mjs", "text/javascript; charset=utf-8"),
            Map.entry(".css", "text/css; charset=utf-8"),
            Map.entry(".svg", "image/svg+xml"),
            Map.entry(".json", "application/json; charset=utf-8"),
            Map.entry(".xml", "application/xml; charset=utf-8"),
            Map.entry(".txt", "text/plain; charset=utf-8"),
            Map.entry(".wasm", "application/wasm"),
            Map.entry(".png", "image/png"),
            Map.entry(".jpg", "image/jpeg"),
            Map.entry(".jpeg", "image/jpeg"),
            Map.entry(".webp", "image/webp"),
            Map.entry(".avif", "image/avif"),
            Map.entry(".gif", "image/gif"),
            Map.entry(".mp3", "audio/mpeg")
    );

    private final StaticResourceResolver staticResourceResolver;

    public StaticResourceNegotiationFilter(StaticResourceResolver staticResourceResolver) {
        this.staticResourceResolver = staticResourceResolver;
    }

    @Override
    public int getOrder() {
        return ServerFilterPhase.SECURITY.order() + 10;
    }

    @Override
    public Publisher<MutableHttpResponse<?>> doFilter(HttpRequest<?> request, ServerFilterChain chain) {
        HttpMethod method = request.getMethod();
        if (method != HttpMethod.GET && method != HttpMethod.HEAD) {
            return chain.proceed(request);
        }

        String rawPath = request.getPath();
        if (shouldSkip(rawPath)) {
            return chain.proceed(request);
        }

        String normalizedPath = normalizePath(rawPath);
        if (normalizedPath == null) {
            return chain.proceed(request);
        }

        String ext = extractExtension(normalizedPath);
        if (!COMPRESSIBLE_EXTS.contains(ext) && !NEGOTIABLE_IMAGE_EXTS.contains(ext)) {
            return chain.proceed(request);
        }

        Optional<URL> baseResourceOpt = staticResourceResolver.resolve(normalizedPath);
        if (baseResourceOpt.isEmpty()) {
            return chain.proceed(request);
        }

        ResolvedVariant variant = resolveVariant(request, normalizedPath, ext, baseResourceOpt.get());
        return Mono.fromCallable(() -> buildResponse(request, method == HttpMethod.HEAD, normalizedPath, variant));
    }

    private boolean shouldSkip(String path) {
        if (path == null || path.isEmpty()) {
            return false;
        }
        return path.equals("/health")
                || path.startsWith("/health/")
                || path.startsWith("/fb/multi/websocket");
    }

    private String normalizePath(String rawPath) {
        if (rawPath == null || rawPath.isEmpty() || rawPath.equals("/")) {
            return "/index.html";
        }
        if (rawPath.contains("..") || rawPath.contains("\\") || rawPath.indexOf('\0') >= 0) {
            return null;
        }
        return rawPath.startsWith("/") ? rawPath : "/" + rawPath;
    }

    private String extractExtension(String path) {
        int lastSlash = path.lastIndexOf('/');
        int lastDot = path.lastIndexOf('.');
        if (lastDot <= lastSlash || lastDot < 0) {
            return "";
        }
        return path.substring(lastDot).toLowerCase(Locale.ROOT);
    }

    private ResolvedVariant resolveVariant(
            HttpRequest<?> request,
            String basePath,
            String ext,
            URL baseUrl
    ) {
        if (NEGOTIABLE_IMAGE_EXTS.contains(ext)) {
            String baseWithoutExt = basePath.substring(0, basePath.length() - ext.length());
            for (ImageVariant candidate : ContentNegotiation.preferredImageFormats(
                    request.getHeaders().get(HttpHeaders.ACCEPT))) {
                Optional<URL> altUrl = staticResourceResolver.resolve(baseWithoutExt + candidate.extension());
                if (altUrl.isPresent()) {
                    return new ResolvedVariant(
                            altUrl.get(),
                            candidate.mediaType(),
                            null,
                            HttpHeaders.ACCEPT,
                            candidate.name().toLowerCase(Locale.ROOT)
                    );
                }
            }
            return new ResolvedVariant(
                    baseUrl,
                    MEDIA_TYPES.getOrDefault(ext, MediaType.APPLICATION_OCTET_STREAM),
                    null,
                    HttpHeaders.ACCEPT,
                    "orig"
            );
        }

        // Ressource compressible (.html, .js, .css, ...)
        String baseMediaType = MEDIA_TYPES.getOrDefault(ext, MediaType.APPLICATION_OCTET_STREAM);
        for (EncodingVariant candidate : ContentNegotiation.preferredEncodings(
                request.getHeaders().get(HttpHeaders.ACCEPT_ENCODING))) {
            Optional<URL> altUrl = staticResourceResolver.resolve(basePath + candidate.suffix());
            if (altUrl.isPresent()) {
                return new ResolvedVariant(
                        altUrl.get(),
                        baseMediaType,
                        candidate.headerValue(),
                        HttpHeaders.ACCEPT_ENCODING,
                        candidate.headerValue()
                );
            }
        }
        return new ResolvedVariant(
                baseUrl,
                baseMediaType,
                null,
                HttpHeaders.ACCEPT_ENCODING,
                "id"
        );
    }

    private MutableHttpResponse<?> buildResponse(
            HttpRequest<?> request,
            boolean isHead,
            String normalizedPath,
            ResolvedVariant variant
    ) throws IOException {
        URLConnection connection = variant.url().openConnection();
        long contentLength = connection.getContentLengthLong();
        long lastModified = connection.getLastModified();
        String etag = "\"" + contentLength + "-" + lastModified + "-" + variant.etagTag() + "\"";
        String cacheControl = cacheControlFor(normalizedPath);

        String ifNoneMatch = request.getHeaders().get(HttpHeaders.IF_NONE_MATCH);
        if (matchesEtag(ifNoneMatch, etag)) {
            MutableHttpResponse<Object> notModified = HttpResponse.notModified();
            applyVariantHeaders(notModified, variant, contentLength, etag, cacheControl, false);
            return notModified;
        }

        if (isHead) {
            MutableHttpResponse<Object> okHead = HttpResponse.ok();
            applyVariantHeaders(okHead, variant, contentLength, etag, cacheControl, true);
            if (lastModified > 0) {
                okHead.getHeaders().lastModified(lastModified);
            }
            return okHead;
        }

        InputStream inputStream = connection.getInputStream();
        StreamedFile file = new StreamedFile(
                inputStream,
                MediaType.of(variant.contentType()),
                Math.max(0L, lastModified),
                contentLength
        );
        MutableHttpResponse<StreamedFile> ok = HttpResponse.ok(file);
        applyVariantHeaders(ok, variant, contentLength, etag, cacheControl, true);
        return ok;
    }

    private void applyVariantHeaders(
            MutableHttpResponse<?> response,
            ResolvedVariant variant,
            long contentLength,
            String etag,
            String cacheControl,
            boolean includeContentHeaders
    ) {
        var headers = response.getHeaders();
        headers.set(HttpHeaders.ETAG, etag);
        headers.set(HttpHeaders.CACHE_CONTROL, cacheControl);

        String mergedVary = ContentNegotiation.mergeVary(headers.get(HttpHeaders.VARY), variant.vary());
        headers.set(HttpHeaders.VARY, mergedVary);

        if (includeContentHeaders) {
            headers.set(HttpHeaders.CONTENT_TYPE, variant.contentType());
            if (variant.contentEncoding() != null) {
                headers.set(HttpHeaders.CONTENT_ENCODING, variant.contentEncoding());
            }
            if (contentLength >= 0) {
                headers.set(HttpHeaders.CONTENT_LENGTH, String.valueOf(contentLength));
            }
        }
    }

    private String cacheControlFor(String normalizedPath) {
        if (normalizedPath.startsWith("/assets/")) {
            return CACHE_IMMUTABLE;
        }
        if (normalizedPath.equals("/index.html")) {
            return CACHE_INDEX;
        }
        return CACHE_DEFAULT;
    }

    private boolean matchesEtag(String ifNoneMatch, String etag) {
        if (ifNoneMatch == null || ifNoneMatch.isBlank()) {
            return false;
        }
        for (String candidate : ifNoneMatch.split(",")) {
            String trimmed = candidate.trim();
            if (trimmed.equals("*") || trimmed.equals(etag) || trimmed.equals("W/" + etag)) {
                return true;
            }
        }
        return false;
    }

    private record ResolvedVariant(
            URL url,
            String contentType,
            String contentEncoding,
            String vary,
            String etagTag
    ) {
    }
}
