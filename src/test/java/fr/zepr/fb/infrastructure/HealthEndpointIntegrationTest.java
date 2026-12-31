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
class HealthEndpointIntegrationTest {

    @Inject
    @Client("/")
    HttpClient httpClient;

    @Test
    void exposesHealthEndpointWithFbjsDetails() {
        HttpResponse<String> response = httpClient.toBlocking().exchange("/health", String.class);

        assertThat(response.getStatus().getCode()).isEqualTo(HttpStatus.OK.getCode());
        String body = response.body();
        assertThat(body)
                .isNotNull()
                .contains("\"status\":\"UP\"")
                .contains("\"fbjs\"")
                .contains("\"totalSlots\":12")
                .contains("\"runningGames\"")
                .contains("\"arenaSessions\"");
    }
}
