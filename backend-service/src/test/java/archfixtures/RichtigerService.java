package archfixtures;

import ch.nacht.service.HibernateFilterService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** Hält alle Konventionen ein – darf keine Verletzung erzeugen. */
@Service
public class RichtigerService {

    private final HibernateFilterService hibernateFilterService;
    private final OrgEntityRepository repository;

    public RichtigerService(HibernateFilterService hibernateFilterService, OrgEntityRepository repository) {
        this.hibernateFilterService = hibernateFilterService;
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<OrgEntity> getAll() {
        hibernateFilterService.enableOrgFilter();
        return repository.findAll();
    }
}
