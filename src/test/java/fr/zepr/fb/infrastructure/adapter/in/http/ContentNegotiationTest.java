package fr.zepr.fb.infrastructure.adapter.in.http;

import fr.zepr.fb.infrastructure.adapter.in.http.ContentNegotiation.EncodingVariant;
import fr.zepr.fb.infrastructure.adapter.in.http.ContentNegotiation.ImageVariant;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ContentNegotiationTest {

    @Test
    void selectsPreferredEncodingRespectingQualityAndExclusion() {
        assertThat(ContentNegotiation.preferredEncodings(null)).isEmpty();
        assertThat(ContentNegotiation.preferredEncodings("identity")).isEmpty();
        assertThat(ContentNegotiation.preferredEncodings("gzip, deflate, br"))
                .containsExactly(EncodingVariant.BROTLI, EncodingVariant.GZIP);
        assertThat(ContentNegotiation.preferredEncodings("gzip;q=1.0, br;q=0.5"))
                .containsExactly(EncodingVariant.GZIP, EncodingVariant.BROTLI);
        assertThat(ContentNegotiation.preferredEncodings("br;q=0, gzip;q=0.8"))
                .containsExactly(EncodingVariant.GZIP);
        assertThat(ContentNegotiation.preferredEncodings("br;q=0, gzip;q=0"))
                .isEmpty();
        assertThat(ContentNegotiation.preferredEncodings("*, br;q=0"))
                .containsExactly(EncodingVariant.GZIP);
    }

    @Test
    void selectsModernImageFormatsOnlyWhenExplicitlyAccepted() {
        assertThat(ContentNegotiation.preferredImageFormats(null)).isEmpty();
        assertThat(ContentNegotiation.preferredImageFormats("*/*")).isEmpty();
        assertThat(ContentNegotiation.preferredImageFormats("image/*")).isEmpty();
        assertThat(ContentNegotiation.preferredImageFormats("image/png")).isEmpty();
        assertThat(ContentNegotiation.preferredImageFormats("image/avif,image/webp,image/png,*/*;q=0.8"))
                .containsExactly(ImageVariant.AVIF, ImageVariant.WEBP);
        assertThat(ContentNegotiation.preferredImageFormats("image/webp,image/avif;q=0.5"))
                .containsExactly(ImageVariant.WEBP, ImageVariant.AVIF);
        assertThat(ContentNegotiation.preferredImageFormats("image/avif;q=0, image/webp"))
                .containsExactly(ImageVariant.WEBP);
    }

    @Test
    void mergesVaryWithoutDuplicatesIgnoringCase() {
        assertThat(ContentNegotiation.mergeVary(null, "Accept-Encoding"))
                .isEqualTo("Accept-Encoding");
        assertThat(ContentNegotiation.mergeVary("Accept-Encoding", "accept-encoding"))
                .isEqualTo("Accept-Encoding");
        assertThat(ContentNegotiation.mergeVary("Origin", "Accept"))
                .isEqualTo("Origin, Accept");
    }
}
