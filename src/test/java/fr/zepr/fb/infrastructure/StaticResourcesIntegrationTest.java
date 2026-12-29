package fr.zepr.fb.infrastructure;

import io.micronaut.http.HttpResponse;
import io.micronaut.http.HttpStatus;
import io.micronaut.http.client.HttpClient;
import io.micronaut.http.client.annotation.Client;
import io.micronaut.test.extensions.junit5.annotation.MicronautTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

@MicronautTest
class StaticResourcesIntegrationTest {

    @Inject
    @Client("/")
    HttpClient httpClient;

    @Test
    void servesBuiltFrontendSpaAndAssetsWithoutShadowingHealth() {
        HttpResponse<String> index = httpClient.toBlocking().exchange("/", String.class);
        assertThat(index.getStatus().getCode()).isEqualTo(HttpStatus.OK.getCode());
        assertThat(index.body())
                .isNotNull()
                .contains("<title>Frozen Bubble</title>")
                .contains("<div id=\"app\"></div>")
                .contains("/assets/index-");

        HttpResponse<byte[]> logo = httpClient.toBlocking().exchange("/fb_logo.png", byte[].class);
        assertThat(logo.getStatus().getCode()).isEqualTo(HttpStatus.OK.getCode());
        assertThat(logo.body()).isNotNull().isNotEmpty();

        HttpResponse<byte[]> penguin = httpClient.toBlocking().exchange("/game/images/penguin.png", byte[].class);
        assertThat(penguin.getStatus().getCode()).isEqualTo(HttpStatus.OK.getCode());
        assertThat(penguin.body()).isNotNull().isNotEmpty();

        HttpResponse<String> health = httpClient.toBlocking().exchange("/health", String.class);
        assertThat(health.getStatus().getCode()).isEqualTo(HttpStatus.OK.getCode());
        assertThat(health.body()).isNotNull().contains("\"status\":\"UP\"").contains("\"fbjs\"");
    }
}
