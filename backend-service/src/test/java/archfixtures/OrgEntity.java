package archfixtures;

import org.hibernate.annotations.Filter;

/** Mandantengefilterte Entity (nur Annotation, kein JPA-Mapping nötig). */
@Filter(name = "orgFilter")
public class OrgEntity {
}
