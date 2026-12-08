package kr.scenehouse.catalog;

import java.util.List;

import kr.scenehouse.catalog.CatalogView.Availability;
import kr.scenehouse.catalog.CatalogView.Show;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class CatalogController {
    private final CatalogStore catalog;

    CatalogController(CatalogStore catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/shows")
    List<Show> list(@RequestParam(required = false) String q, @RequestParam(required = false) String genre) {
        return catalog.shows(q, genre);
    }

    @GetMapping("/shows/{slug}")
    Show get(@PathVariable String slug) {
        return catalog.show(slug);
    }

    @GetMapping("/sessions/{id}/seats")
    Availability seats(@PathVariable long id) {
        return catalog.seats(id);
    }
}
