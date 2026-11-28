package com.parkpredict.api.parking;

import org.hibernate.boot.model.FunctionContributions;
import org.hibernate.boot.model.FunctionContributor;
import org.hibernate.type.StandardBasicTypes;

public final class ParkingSpatialFunctions implements FunctionContributor {
    private static final String ORIGIN = "(ST_SetSRID(ST_MakePoint(?2,?3),4326)::geography)";

    @Override
    public void contributeFunctions(FunctionContributions contributions) {
        var registry = contributions.getFunctionRegistry();
        var types = contributions.getTypeConfiguration().getBasicTypeRegistry();
        registry.registerPattern("parking_bbox", "ST_Intersects(?1, ST_MakeEnvelope(?2,?3,?4,?5,4326))",
            types.resolve(StandardBasicTypes.BOOLEAN));
        registry.registerPattern("parking_radius", "ST_DWithin((?1::geography)," + ORIGIN + ",?4)",
            types.resolve(StandardBasicTypes.BOOLEAN));
        registry.registerPattern("parking_distance", "ST_Distance((?1::geography)," + ORIGIN + ")",
            types.resolve(StandardBasicTypes.DOUBLE));
    }
}
