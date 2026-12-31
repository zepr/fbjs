package fr.zepr.fb.infrastructure;

import io.micronaut.runtime.server.EmbeddedServer;
import io.micronaut.test.extensions.junit5.annotation.MicronautTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import static org.assertj.core.api.Assertions.assertThat;

@MicronautTest
class StaticResourcesIntegrationTest {

    private static final Pattern JS_ASSET_PATTERN = Pattern.compile("/assets/index-[^\"']+\\.js");

    @Inject
    EmbeddedServer server;

    private final HttpClient rawClient = HttpClient.newHttpClient();

    @Test
    void servesSecurityHeadersAndNegotiatesCompressionAndModernImages() throws Exception {
        // 1. Index HTML (identity)
        HttpResponse<byte[]> indexIdentity = get("/", "Accept-Encoding", "identity");
        assertThat(indexIdentity.statusCode()).isEqualTo(200);
        assertSecurityHeaders(indexIdentity);
        assertThat(indexIdentity.headers().firstValue("Content-Encoding")).isEmpty();
        assertThat(indexIdentity.headers().firstValue("Vary")).hasValue("Accept-Encoding");
        assertThat(indexIdentity.headers().firstValue("Cache-Control")).hasValue("no-cache");
        String html = new String(indexIdentity.body(), StandardCharsets.UTF_8);
        assertThat(html)
                .contains("<title>Frozen Bubble</title>")
                .contains("<div id=\"app\"></div>")
                .contains("/assets/index-");

        // 2. Index HTML (Brotli)
        HttpResponse<byte[]> indexBr = get("/", "Accept-Encoding", "br, gzip");
        assertThat(indexBr.statusCode()).isEqualTo(200);
        assertSecurityHeaders(indexBr);
        assertThat(indexBr.headers().firstValue("Content-Encoding")).hasValue("br");
        assertThat(indexBr.headers().firstValue("Vary")).hasValue("Accept-Encoding");
        assertThat(indexBr.body().length).isLessThan(indexIdentity.body().length);

        // 3. Index HTML (Gzip when br excluded via q=0)
        HttpResponse<byte[]> indexGz = get("/", "Accept-Encoding", "br;q=0, gzip;q=1");
        assertThat(indexGz.statusCode()).isEqualTo(200);
        assertThat(indexGz.headers().firstValue("Content-Encoding")).hasValue("gzip");
        assertThat(indexGz.headers().firstValue("Vary")).hasValue("Accept-Encoding");
        try (GZIPInputStream gis = new GZIPInputStream(new ByteArrayInputStream(indexGz.body()))) {
            assertThat(new String(gis.readAllBytes(), StandardCharsets.UTF_8)).isEqualTo(html);
        }

        // 4. ETag distinct per variant + 304 Not Modified
        String brEtag = indexBr.headers().firstValue("ETag").orElseThrow();
        String gzEtag = indexGz.headers().firstValue("ETag").orElseThrow();
        String idEtag = indexIdentity.headers().firstValue("ETag").orElseThrow();
        assertThat(brEtag).isNotEqualTo(gzEtag).isNotEqualTo(idEtag);

        HttpRequest conditional = HttpRequest.newBuilder(uri("/"))
                .header("Accept-Encoding", "br")
                .header("If-None-Match", brEtag)
                .GET()
                .build();
        HttpResponse<byte[]> notModified = rawClient.send(conditional, HttpResponse.BodyHandlers.ofByteArray());
        assertThat(notModified.statusCode()).isEqualTo(304);
        assertSecurityHeaders(notModified);
        assertThat(notModified.body()).isEmpty();

        // 5. Hashed JS bundle: immutable cache + Brotli + HEAD without body
        Matcher matcher = JS_ASSET_PATTERN.matcher(html);
        assertThat(matcher.find()).isTrue();
        String jsPath = matcher.group();

        HttpResponse<byte[]> jsBr = get(jsPath, "Accept-Encoding", "br");
        assertThat(jsBr.statusCode()).isEqualTo(200);
        assertSecurityHeaders(jsBr);
        assertThat(jsBr.headers().firstValue("Content-Encoding")).hasValue("br");
        assertThat(jsBr.headers().firstValue("Content-Type").orElse("")).contains("javascript");
        assertThat(jsBr.headers().firstValue("Cache-Control")).hasValue("public, max-age=31536000, immutable");

        HttpRequest headReq = HttpRequest.newBuilder(uri(jsPath))
                .header("Accept-Encoding", "br")
                .method("HEAD", HttpRequest.BodyPublishers.noBody())
                .build();
        HttpResponse<byte[]> jsHead = rawClient.send(headReq, HttpResponse.BodyHandlers.ofByteArray());
        assertThat(jsHead.statusCode()).isEqualTo(200);
        assertThat(jsHead.headers().firstValue("Content-Encoding")).hasValue("br");
        assertThat(jsHead.body()).isEmpty();

        // 6. Image negotiation: AVIF > WebP > PNG original
        HttpResponse<byte[]> logoPng = get("/fb_logo.png", "Accept", "image/png");
        assertThat(logoPng.statusCode()).isEqualTo(200);
        assertSecurityHeaders(logoPng);
        assertThat(logoPng.headers().firstValue("Content-Type")).hasValue("image/png");
        assertThat(logoPng.headers().firstValue("Vary")).hasValue("Accept");
        assertThat(logoPng.body()).startsWith((byte) 0x89, (byte) 'P', (byte) 'N', (byte) 'G');

        HttpResponse<byte[]> logoWebp = get("/fb_logo.png", "Accept", "image/webp");
        assertThat(logoWebp.statusCode()).isEqualTo(200);
        assertThat(logoWebp.headers().firstValue("Content-Type")).hasValue("image/webp");
        assertThat(logoWebp.headers().firstValue("Vary")).hasValue("Accept");
        assertThat(new String(logoWebp.body(), 0, 4, StandardCharsets.US_ASCII)).isEqualTo("RIFF");
        assertThat(new String(logoWebp.body(), 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");
        assertThat(logoWebp.body().length).isLessThan(logoPng.body().length);

        HttpResponse<byte[]> logoAvif = get("/fb_logo.png", "Accept", "image/avif,image/webp,*/*");
        assertThat(logoAvif.statusCode()).isEqualTo(200);
        assertThat(logoAvif.headers().firstValue("Content-Type")).hasValue("image/avif");
        assertThat(logoAvif.headers().firstValue("Vary")).hasValue("Accept");
        assertThat(new String(logoAvif.body(), 4, 8, StandardCharsets.US_ASCII)).isEqualTo("ftypavif");
        assertThat(logoAvif.body().length).isLessThan(logoPng.body().length);

        // 7. Non-negotiated resources (mp3, gif) remain untouched
        HttpResponse<byte[]> mp3 = get("/game/sounds/launch.mp3", "Accept-Encoding", "br, gzip");
        assertThat(mp3.statusCode()).isEqualTo(200);
        assertThat(mp3.headers().firstValue("Content-Encoding")).isEmpty();

        HttpResponse<byte[]> gif = get("/game/images/bubble-1.gif", "Accept", "image/avif,image/webp");
        assertThat(gif.statusCode()).isEqualTo(200);
        assertThat(gif.headers().firstValue("Content-Type").orElse("")).contains("image/gif");

        // 8. Sourcemaps excluded from production build
        HttpResponse<byte[]> sourcemap = get(jsPath + ".map", "Accept-Encoding", "identity");
        assertThat(sourcemap.statusCode()).isEqualTo(404);

        // 9. /health remains unshadowed and carries security headers
        HttpResponse<byte[]> health = get("/health", "Accept-Encoding", "identity");
        assertThat(health.statusCode()).isEqualTo(200);
        assertSecurityHeaders(health);
        assertThat(new String(health.body(), StandardCharsets.UTF_8))
                .contains("\"status\":\"UP\"")
                .contains("\"fbjs\"");
    }

    private void assertSecurityHeaders(HttpResponse<?> response) {
        assertThat(response.headers().firstValue("X-Frame-Options")).hasValue("DENY");
        assertThat(response.headers().firstValue("Content-Security-Policy")).hasValue("frame-ancestors 'none'");
        assertThat(response.headers().firstValue("X-Content-Type-Options")).hasValue("nosniff");
        assertThat(response.headers().firstValue("Referrer-Policy")).hasValue("strict-origin-when-cross-origin");
    }

    private HttpResponse<byte[]> get(String path, String headerName, String headerValue) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(uri(path))
                .header(headerName, headerValue)
                .GET()
                .build();
        return rawClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
    }

    private URI uri(String path) {
        return URI.create("http://127.0.0.1:" + server.getPort() + path);
    }
}
