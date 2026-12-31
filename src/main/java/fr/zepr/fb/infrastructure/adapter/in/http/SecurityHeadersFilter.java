package fr.zepr.fb.infrastructure.adapter.in.http;

import io.micronaut.http.HttpRequest;
import io.micronaut.http.MutableHttpResponse;
import io.micronaut.http.annotation.Filter;
import io.micronaut.http.filter.HttpServerFilter;
import io.micronaut.http.filter.ServerFilterChain;
import io.micronaut.http.filter.ServerFilterPhase;
import org.reactivestreams.Publisher;
import reactor.core.publisher.Flux;

/**
 * Ajoute les en-têtes de sécurité HTTP sur toutes les réponses (protection anti-iframe
 * via {@code X-Frame-Options: DENY} et {@code Content-Security-Policy: frame-ancestors 'none'},
 * protection MIME sniffing et politique Referrer).
 */
@Filter(Filter.MATCH_ALL_PATTERN)
public class SecurityHeadersFilter implements HttpServerFilter {

    public static final String X_FRAME_OPTIONS_VALUE = "DENY";
    public static final String CSP_FRAME_ANCESTORS_VALUE = "frame-ancestors 'none'";
    public static final String X_CONTENT_TYPE_OPTIONS_VALUE = "nosniff";
    public static final String REFERRER_POLICY_VALUE = "strict-origin-when-cross-origin";

    @Override
    public int getOrder() {
        return ServerFilterPhase.FIRST.order() + 10;
    }

    @Override
    public Publisher<MutableHttpResponse<?>> doFilter(HttpRequest<?> request, ServerFilterChain chain) {
        return Flux.from(chain.proceed(request))
                .doOnNext(this::applyHeaders);
    }

    private void applyHeaders(MutableHttpResponse<?> response) {
        var headers = response.getHeaders();
        headers.set("X-Frame-Options", X_FRAME_OPTIONS_VALUE);
        if (!headers.contains("Content-Security-Policy")) {
            headers.set("Content-Security-Policy", CSP_FRAME_ANCESTORS_VALUE);
        }
        headers.set("X-Content-Type-Options", X_CONTENT_TYPE_OPTIONS_VALUE);
        headers.set("Referrer-Policy", REFERRER_POLICY_VALUE);
    }
}
