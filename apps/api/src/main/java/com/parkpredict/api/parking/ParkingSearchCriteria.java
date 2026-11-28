package com.parkpredict.api.parking;

import static com.parkpredict.api.parking.ParkingSearchProblem.invalid;

record ParkingSearchCriteria(Mode mode, Box box, Position target, Integer radius,
                             String name, String address, String ownership, String lotType, String feeType,
                             Integer minSpaces, Boolean accessibleParking, Boolean validLocation, Sort sort, int limit) {
    enum Mode { LIST, BBOX, RADIUS }
    enum Sort { ID, NAME, SPACES, DISTANCE }
    record Box(double west, double south, double east, double north) {}
    record Position(double longitude, double latitude) {}

    static ParkingSearchCriteria from(ParkingSearchRequest request, Mode fixedMode) {
        var mode = parseMode(request.mode(), fixedMode);
        var hasBox = request.west() != null || request.south() != null || request.east() != null || request.north() != null;
        var hasRadius = request.longitude() != null || request.latitude() != null
            || request.radiusM() != null || request.radiusMeters() != null;
        var hasDestination = request.destinationLongitude() != null || request.destinationLatitude() != null;
        Box box = null;
        Position target = null;
        Integer radius = null;
        switch (mode) {
            case LIST -> {
                if (hasBox || hasRadius || hasDestination) throw invalid("mode", "SPATIAL_PARAMETERS_REQUIRE_MODE");
            }
            case BBOX -> {
                if (hasRadius) throw invalid("mode", "MIXED_SPATIAL_PARAMETERS");
                if (request.cursor() != null) throw invalid("cursor", "MAP_DOES_NOT_PAGE");
                position(request.west(), request.south(), "west", "south");
                position(request.east(), request.north(), "east", "north");
                double width = request.east() - request.west();
                double height = request.north() - request.south();
                if (width <= 0 || height <= 0 || width > 2 || height > 2) {
                    throw invalid("bounds", "INVALID_OR_EXCESSIVE_BOUNDS");
                }
                box = new Box(request.west(), request.south(), request.east(), request.north());
                if (hasDestination) {
                    target = position(request.destinationLongitude(), request.destinationLatitude(),
                        "destinationLongitude", "destinationLatitude");
                }
            }
            case RADIUS -> {
                if (hasBox || hasDestination) throw invalid("mode", "MIXED_SPATIAL_PARAMETERS");
                target = position(request.longitude(), request.latitude(), "longitude", "latitude");
                if (request.radiusM() != null && request.radiusMeters() != null) {
                    throw invalid("radiusM", "SUPPLY_ONE_RADIUS");
                }
                radius = request.radiusM() != null ? request.radiusM() : request.radiusMeters();
                if (radius == null || radius < 1 || radius > 10_000) throw invalid("radiusM", "OUT_OF_RANGE");
            }
        }
        var sort = parseSort(request.sort(), mode);
        if (sort == Sort.DISTANCE && target == null) throw invalid("sort", "DISTANCE_REQUIRES_CENTER");
        int maximum = mode == Mode.BBOX ? 300 : 100;
        int limit = request.limit() != null ? request.limit() : (mode == Mode.BBOX ? maximum : 30);
        if (limit < 1 || limit > maximum) throw invalid("limit", "OUT_OF_RANGE");
        return new ParkingSearchCriteria(mode, box, target, radius, trim(request.name()), trim(request.address()),
            nameOf(request.ownership()), nameOf(request.lotType()), nameOf(request.feeType()), request.minSpaces(),
            request.accessibleParking(), request.validLocation(), sort, limit);
    }

    private static Mode parseMode(String input, Mode fixed) {
        if (input == null) return fixed == null ? Mode.LIST : fixed;
        var mode = switch (input) {
            case "list" -> Mode.LIST;
            case "bbox" -> Mode.BBOX;
            case "radius" -> Mode.RADIUS;
            default -> throw invalid("mode", "UNKNOWN_MODE");
        };
        if (fixed != null && mode != fixed) throw invalid("mode", "ROUTE_MODE_MISMATCH");
        return mode;
    }

    private static Sort parseSort(String input, Mode mode) {
        if (input == null) return mode == Mode.RADIUS ? Sort.DISTANCE : Sort.ID;
        return switch (input) {
            case "id" -> Sort.ID;
            case "name" -> Sort.NAME;
            case "spaces" -> Sort.SPACES;
            case "distance" -> Sort.DISTANCE;
            default -> throw invalid("sort", "UNKNOWN_SORT");
        };
    }

    private static Position position(Double longitude, Double latitude, String xField, String yField) {
        if (!within(longitude, 180)) throw invalid(xField, "INVALID_LONGITUDE");
        if (!within(latitude, 90)) throw invalid(yField, "INVALID_LATITUDE");
        return new Position(longitude, latitude);
    }

    private static boolean within(Double value, double bound) {
        return value != null && Double.isFinite(value) && value >= -bound && value <= bound;
    }

    private static String trim(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static String nameOf(Enum<?> value) {
        return value == null ? null : value.name();
    }
}
