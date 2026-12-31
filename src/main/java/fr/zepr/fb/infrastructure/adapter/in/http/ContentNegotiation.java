package fr.zepr.fb.infrastructure.adapter.in.http;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Analyse RFC 9110 des en-têtes {@code Accept-Encoding} et {@code Accept}
 * afin de sélectionner la meilleure variante pré-générée d'une ressource statique.
 */
public final class ContentNegotiation {

    public enum EncodingVariant {
        BROTLI("br", ".br"),
        GZIP("gzip", ".gz"),
        IDENTITY(null, "");

        private final String headerValue;
        private final String suffix;

        EncodingVariant(String headerValue, String suffix) {
            this.headerValue = headerValue;
            this.suffix = suffix;
        }

        public String headerValue() {
            return headerValue;
        }

        public String suffix() {
            return suffix;
        }
    }

    public enum ImageVariant {
        AVIF("image/avif", ".avif"),
        WEBP("image/webp", ".webp"),
        ORIGINAL(null, "");

        private final String mediaType;
        private final String extension;

        ImageVariant(String mediaType, String extension) {
            this.mediaType = mediaType;
            this.extension = extension;
        }

        public String mediaType() {
            return mediaType;
        }

        public String extension() {
            return extension;
        }
    }

    private ContentNegotiation() {
    }

    /**
     * Retourne l'ordre de préférence des encodages compressés acceptés par le client
     * ({@code br} puis {@code gzip}, en respectant les poids {@code ;q=}).
     * {@code IDENTITY} n'est jamais inclus : il reste le repli implicite.
     */
    public static List<EncodingVariant> preferredEncodings(String acceptEncodingHeader) {
        if (acceptEncodingHeader == null || acceptEncodingHeader.isBlank()) {
            return List.of();
        }

        double brQ = -1.0;
        double gzipQ = -1.0;
        double wildcardQ = -1.0;

        for (String token : acceptEncodingHeader.split(",")) {
            ParsedToken parsed = parseToken(token);
            if (parsed == null) {
                continue;
            }
            switch (parsed.name()) {
                case "br" -> brQ = parsed.quality();
                case "gzip", "x-gzip" -> gzipQ = Math.max(gzipQ, parsed.quality());
                case "*" -> wildcardQ = parsed.quality();
                default -> {
                    // Encodage ignoré (deflate, identity, zstd, ...)
                }
            }
        }

        double effectiveBr = brQ >= 0 ? brQ : wildcardQ;
        double effectiveGzip = gzipQ >= 0 ? gzipQ : wildcardQ;

        List<EncodingVariant> result = new ArrayList<>(2);
        if (effectiveBr > 0 && effectiveGzip > 0) {
            if (effectiveBr >= effectiveGzip) {
                result.add(EncodingVariant.BROTLI);
                result.add(EncodingVariant.GZIP);
            } else {
                result.add(EncodingVariant.GZIP);
                result.add(EncodingVariant.BROTLI);
            }
        } else if (effectiveBr > 0) {
            result.add(EncodingVariant.BROTLI);
        } else if (effectiveGzip > 0) {
            result.add(EncodingVariant.GZIP);
        }
        return result;
    }

    /**
     * Retourne l'ordre de préférence des formats d'image modernes explicitement acceptés
     * ({@code image/avif} puis {@code image/webp}).
     * Les wildcards ({@code *&#47;*}, {@code image/*}) n'activent pas AVIF/WebP afin
     * de préserver la compatibilité avec les clients anciens ou non-navigateurs.
     */
    public static List<ImageVariant> preferredImageFormats(String acceptHeader) {
        if (acceptHeader == null || acceptHeader.isBlank()) {
            return List.of();
        }

        double avifQ = 0.0;
        double webpQ = 0.0;

        for (String token : acceptHeader.split(",")) {
            ParsedToken parsed = parseToken(token);
            if (parsed == null) {
                continue;
            }
            switch (parsed.name()) {
                case "image/avif" -> avifQ = parsed.quality();
                case "image/webp" -> webpQ = parsed.quality();
                default -> {
                    // Ignorer les autres types et wildcards
                }
            }
        }

        List<ImageVariant> result = new ArrayList<>(2);
        if (avifQ > 0 && webpQ > 0) {
            if (avifQ >= webpQ) {
                result.add(ImageVariant.AVIF);
                result.add(ImageVariant.WEBP);
            } else {
                result.add(ImageVariant.WEBP);
                result.add(ImageVariant.AVIF);
            }
        } else if (avifQ > 0) {
            result.add(ImageVariant.AVIF);
        } else if (webpQ > 0) {
            result.add(ImageVariant.WEBP);
        }
        return result;
    }

    /** Fusionne une valeur dans un en-tête {@code Vary} sans doublon (insensible à la casse). */
    public static String mergeVary(String existingVary, String valueToAdd) {
        if (valueToAdd == null || valueToAdd.isBlank()) {
            return existingVary == null ? "" : existingVary;
        }
        Set<String> seenLower = new LinkedHashSet<>();
        List<String> values = new ArrayList<>();
        if (existingVary != null && !existingVary.isBlank()) {
            for (String part : existingVary.split(",")) {
                String trimmed = part.trim();
                if (!trimmed.isEmpty() && seenLower.add(trimmed.toLowerCase(Locale.ROOT))) {
                    values.add(trimmed);
                }
            }
        }
        String trimmedAdd = valueToAdd.trim();
        if (seenLower.add(trimmedAdd.toLowerCase(Locale.ROOT))) {
            values.add(trimmedAdd);
        }
        return String.join(", ", values);
    }

    private static ParsedToken parseToken(String rawToken) {
        String trimmed = rawToken.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        String[] parts = trimmed.split(";");
        String name = parts[0].trim().toLowerCase(Locale.ROOT);
        if (name.isEmpty()) {
            return null;
        }

        double quality = 1.0;
        for (int i = 1; i < parts.length; i++) {
            String param = parts[i].trim().toLowerCase(Locale.ROOT);
            if (param.startsWith("q=")) {
                try {
                    double parsed = Double.parseDouble(param.substring(2).trim());
                    if (Double.isNaN(parsed) || parsed < 0.0 || parsed > 1.0) {
                        return null;
                    }
                    quality = parsed;
                } catch (NumberFormatException e) {
                    return null;
                }
                break;
            }
        }
        return new ParsedToken(name, quality);
    }

    private record ParsedToken(String name, double quality) {
    }
}
