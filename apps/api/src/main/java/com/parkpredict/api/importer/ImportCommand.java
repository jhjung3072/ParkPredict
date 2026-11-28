package com.parkpredict.api.importer;

import com.parkpredict.api.ParkPredictApiApplication;
import com.parkpredict.api.parking.ParkingCatalogPublisher;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Properties;

import static com.parkpredict.api.importer.ImportFailure.Reason.CONFIGURATION;
import static com.parkpredict.api.importer.ImportFailure.Reason.DATABASE;

@Component
@Profile("import")
public class ImportCommand implements ApplicationRunner {
    private static final String EXECUTE = "execute-parking-import";
    private static final String KEY = "PUBLIC_DATA_SERVICE_KEY";
    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private final Environment environment;
    private ImportResult result;

    ImportCommand(Environment environment) {
        this.environment = environment;
    }

    public static void main(String[] args) {
        var result = launch(args, System.getenv(KEY), System.getenv("POSTGRES_PASSWORD"));
        System.out.println("IMPORT_RESULT " + MAPPER.writeValueAsString(result));
        System.exit(result.exitCode());
    }

    static ImportResult launch(String[] args, String key, String password) {
        if (args.length != 1 || !args[0].equals("--" + EXECUTE) || key == null || key.isBlank()
            || password == null || password.isBlank()) {
            return ImportResult.refused(CONFIGURATION);
        }
        var app = new SpringApplication(ParkPredictApiApplication.class);
        app.setBannerMode(Banner.Mode.OFF);
        app.setWebApplicationType(WebApplicationType.NONE);
        try (var context = app.run("--" + EXECUTE, "--spring.profiles.active=import", "--spring.main.web-application-type=none",
            "--logging.level.root=OFF", "--logging.level.org.springframework.web.client=OFF",
            "--debug=false", "--trace=false")) {
            return context.getBean(ImportCommand.class).result;
        } catch (RuntimeException failure) {
            return ImportResult.refused(DATABASE);
        }
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!args.containsOption(EXECUTE)
            || !"none".equals(environment.getProperty("spring.main.web-application-type"))) {
            throw new ImportFailure(CONFIGURATION);
        }
        var key = environment.getProperty(KEY);
        var password = environment.getProperty("spring.datasource.password");
        if (key == null || key.isBlank() || password == null || password.isBlank()) {
            result = ImportResult.refused(CONFIGURATION);
            return;
        }
        var database = new DriverManagerDataSource(environment.getRequiredProperty("spring.datasource.url"),
            environment.getRequiredProperty("spring.datasource.username"), password);
        var properties = new Properties();
        properties.setProperty("connectTimeout", "5");
        properties.setProperty("reWriteBatchedInserts", "true");
        database.setConnectionProperties(properties);
        try (var source = new NationalParkingSourceClient(NationalParkingSourceClient.ENDPOINT, key.strip(),
            Duration.ofSeconds(10), Duration.ofMillis(250), MAPPER)) {
            var normalizer = new ParkingRecordNormalizer(
                environment.getProperty("PUBLIC_DATA_WGS84_CONFIRMED", Boolean.class, false),
                LocalDate.now(ZoneId.of("Asia/Seoul")));
            result = new ParkingImportService(new ParkingImportStore(database, MAPPER),
                new ParkingCatalogPublisher(), source, normalizer, MAPPER, 1000).execute();
        } catch (ImportFailure failure) {
            result = ImportResult.refused(failure.reason);
        }
    }
}
