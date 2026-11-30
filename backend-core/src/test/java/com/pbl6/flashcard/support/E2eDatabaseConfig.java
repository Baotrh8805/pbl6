package com.pbl6.flashcard.support;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Files;

/** Chỉ cho profile e2e: smoke test chạy trên Postgres nhúng, không ghi rác vào Supabase. */
@Configuration
@Profile("e2e")
public class E2eDatabaseConfig {

    @Bean(destroyMethod = "close")
    public EmbeddedPostgres embeddedPostgres() throws IOException {
        var dataDir = Files.createTempDirectory("pbl6-e2e-pg-");
        return EmbeddedPostgres.builder()
                .setLocaleConfig("locale", "C")
                .setDataDirectory(dataDir)
                .setCleanDataDirectory(true)
                .start();
    }

    @Bean
    public DataSource dataSource(EmbeddedPostgres postgres) {
        return postgres.getPostgresDatabase();
    }
}
