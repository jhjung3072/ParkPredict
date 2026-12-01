plugins {
    java
    id("org.springframework.boot") version "4.2.0"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "com.parkpredict"
version = "0.0.1-SNAPSHOT"
description = "ParkPredict Backend API"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(25)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("io.micrometer:micrometer-registry-prometheus")
    implementation("io.sentry:sentry-spring-boot-4-starter:8.66.0")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-data-redis")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.boot:spring-boot-starter-kafka")
    constraints {
        runtimeOnly("at.yawk.lz4:lz4-java:1.11.4") {
            because("Kafka 전이 의존성의 CVE-2026-106449, CVE-2026-106450, CVE-2026-106451 수정")
        }
        runtimeOnly("org.xerial.snappy:snappy-java:1.1.10.12") {
            because("Kafka 전이 의존성의 CVE-2026-93451, CVE-2026-108106, CVE-2026-116590 수정")
        }
    }
    implementation("org.hibernate.orm:hibernate-spatial")
    implementation("io.github.openfeign.querydsl:querydsl-jpa:7.7")
    annotationProcessor("io.github.openfeign.querydsl:querydsl-apt:7.7:jpa")
    annotationProcessor("jakarta.persistence:jakarta.persistence-api")
    annotationProcessor("jakarta.annotation:jakarta.annotation-api")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:3.2.1")
    runtimeOnly("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
    testImplementation("org.springframework.boot:spring-boot-starter-actuator-test")
    testImplementation("org.springframework.boot:spring-boot-starter-validation-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("org.testcontainers:testcontainers-kafka")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test> {
    useJUnitPlatform()
}

springBoot {
    mainClass = "com.parkpredict.api.ParkPredictApiApplication"
}

tasks.register<JavaExec>("importParking") {
    group = "application"
    description = "Import the national parking catalog once"
    classpath = sourceSets.main.get().runtimeClasspath
    mainClass = "com.parkpredict.api.importer.ImportCommand"
    javaLauncher = javaToolchains.launcherFor(java.toolchain)
    args("--execute-parking-import")
}

tasks.register<JavaExec>("linkSeoulParking") {
    group = "application"
    description = "Review or apply verified Seoul parking links"
    classpath = sourceSets.main.get().runtimeClasspath
    mainClass = "com.parkpredict.api.availability.SeoulLinkCommand"
    javaLauncher = javaToolchains.launcherFor(java.toolchain)
}

tasks.register<JavaExec>("linkTsParking") {
    group = "application"
    description = "Review or apply verified TS parking links"
    classpath = sourceSets.main.get().runtimeClasspath
    mainClass = "com.parkpredict.api.availability.TsLinkCommand"
    javaLauncher = javaToolchains.launcherFor(java.toolchain)
}

tasks.register<JavaExec>("benchmarkAvailability") {
    group = "verification"
    description = "Measure availability on two isolated API processes with mock Seoul data"
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass = "com.parkpredict.api.availability.AvailabilityBenchmark"
    javaLauncher = javaToolchains.launcherFor(java.toolchain)
    args(rootProject.layout.projectDirectory.file("../../.portfolio-local/benchmarks/step-10-backend.json").asFile.absolutePath)
}
