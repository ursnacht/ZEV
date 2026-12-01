package archfixtures;

import ch.nacht.service.HibernateFilterService;
import org.springframework.stereotype.Service;

import java.util.List;

/** Verletzt: kein @Transactional, enableOrgFilter fehlt bzw. kommt erst nach dem Repository-Zugriff. */
@Service
public class FalscherService {

    private final HibernateFilterService hibernateFilterService;
    private final OrgEntityRepository repository;

    public FalscherService(HibernateFilterService hibernateFilterService, OrgEntityRepository repository) {
        this.hibernateFilterService = hibernateFilterService;
        this.repository = repository;
    }

    public List<OrgEntity> ohneFilter() {
        return repository.findAll();
    }

    public List<OrgEntity> filterZuSpaet() {
        List<OrgEntity> alle = repository.findAll();
        hibernateFilterService.enableOrgFilter();
        return alle;
    }
}
