package com.parkpredict.api.parking;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
class ParkingSearchService {
    private final ParkingSearchRepository search;
    private final ParkingLotRepository lots;

    ParkingSearchService(ParkingSearchRepository search, ParkingLotRepository lots) {
        this.search = search;
        this.lots = lots;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ParkingSearchResult search(ParkingSearchRequest request, ParkingSearchCriteria.Mode fixedMode) {
        var criteria = ParkingSearchCriteria.from(request, fixedMode);
        var map = criteria.mode() == ParkingSearchCriteria.Mode.BBOX;
        var revision = map ? null : search.revision();
        var scope = map ? null : ParkingSearchCursor.scopeOf(criteria);
        var cursor = ParkingSearchCursor.read(request.cursor(), revision, scope, criteria.sort());
        var rows = search.search(criteria, cursor);
        var more = rows.size() > criteria.limit();
        var visible = more ? rows.subList(0, criteria.limit()) : rows;
        var next = more && !map
            ? ParkingSearchCursor.encode(revision, scope, visible.getLast(), criteria.sort()) : null;
        return new ParkingSearchResult(visible, next, map && more);
    }

    @Transactional(readOnly = true)
    public ParkingSearchResult.Detail detail(UUID id) {
        return lots.findById(id).orElseThrow(ParkingSearchProblem::notFound).toDetail();
    }
}
