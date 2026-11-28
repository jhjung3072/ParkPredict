package com.parkpredict.api.importer;

import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ImportCommandTest {
    @Test
    void refusesMissingKeyOrExplicitOptInBeforeStartingSpring() {
        assertThat(ImportCommand.launch(new String[]{"--execute-parking-import"}, "", "dummy-db").reason())
            .isEqualTo("CONFIGURATION");
        assertThat(ImportCommand.launch(new String[]{"--execute-parking-import"}, "dummy", "").reason())
            .isEqualTo("CONFIGURATION");
        assertThat(ImportCommand.launch(new String[0], "dummy", "dummy-db").exitCode()).isNotZero();
    }

    @Test
    void requiresBothNonWebContextAndExplicitOptIn() {
        var withoutNonWeb = new ImportCommand(new MockEnvironment());
        assertThatThrownBy(() -> withoutNonWeb.run(new DefaultApplicationArguments("--execute-parking-import")))
            .hasMessage("CONFIGURATION");
        var withoutOptIn = new ImportCommand(new MockEnvironment().withProperty("spring.main.web-application-type", "none"));
        assertThatThrownBy(() -> withoutOptIn.run(new DefaultApplicationArguments()))
            .hasMessage("CONFIGURATION");
    }
}
