package ch.nacht.entity;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.Filter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Entity representing a tenant with lease period.
 */
@Entity
@Table(name = "mieter", schema = "zev")
@Filter(name = "orgFilter", condition = "org_id = :orgId")
public class Mieter {

    /** Hoechstlaenge von Name, Zusatz, Strasse und Ort: eine Zeile der Anschrift auf der Rechnung. */
    public static final int ANSCHRIFT_MAX = 45;

    // Nur lesbar fuer Jackson: Eine ID aus dem Request-Body machte aus dem save ein merge auf einen
    // beliebigen, auch fremden Datensatz (FremdeIdBeimSpeichernIT). PUT nimmt die ID aus dem Pfad.
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "mieter_seq")
    @SequenceGenerator(name = "mieter_seq", sequenceName = "zev.mieter_seq", allocationSize = 1)
    private Long id;

    // Nur lesbar fuer Jackson: Den Mandanten setzt der Service, nie der Request-Body.
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    @Column(name = "org_id", nullable = false)
    private Long orgId;

    // Name, Zusatz, Strasse und Ort: hoechstens 45 Zeichen - so viel fasst eine Zeile der Anschrift
    // auf der Rechnung (Specs/Mieterverwaltung.md, FR-4). Die Spalten sind breiter (150 bzw. 100):
    // Sie wurden nicht verengt, damit die Migration nicht an bestehenden laengeren Werten scheitert.
    @NotBlank(message = "Name is required")
    @Size(max = ANSCHRIFT_MAX, message = "Name must not exceed 45 characters")
    @Column(name = "name", length = 150, nullable = false)
    private String name;

    /**
     * Adresszusatz zwischen Name und Strasse, z.B. «c/o» oder ein Firmenname
     * (Specs/Mieterverwaltung.md, FR-1). Optional; auf der Rechnung steht er nur, wenn er
     * nicht leer ist (FR-4).
     */
    @Size(max = ANSCHRIFT_MAX, message = "Zusatz must not exceed 45 characters")
    @Column(name = "zusatz", length = 150)
    private String zusatz;

    @NotBlank(message = "Strasse is required")
    @Size(max = ANSCHRIFT_MAX, message = "Strasse must not exceed 45 characters")
    @Column(name = "strasse", length = 150, nullable = false)
    private String strasse;

    @NotBlank(message = "PLZ is required")
    @Size(max = 20, message = "PLZ must not exceed 20 characters")
    @Column(name = "plz", length = 20, nullable = false)
    private String plz;

    @NotBlank(message = "Ort is required")
    @Size(max = ANSCHRIFT_MAX, message = "Ort must not exceed 45 characters")
    @Column(name = "ort", length = 100, nullable = false)
    private String ort;

    @NotNull(message = "Mietbeginn is required")
    @Column(name = "mietbeginn", nullable = false)
    private LocalDate mietbeginn;

    @Column(name = "mietende")
    private LocalDate mietende;

    /**
     * Monatliche Akonto-Zahlung für Nebenkosten (Specs/Nebenkosten/Abrechnung.md, FR-4).
     *
     * <p>Stammdatum und blosser <b>Vorschlag</b>: In der Abrechnung ist der Betrag je Mieter
     * überschreibbar, weil eine Änderung hier rückwirkend nichts an bereits geflossenen Zahlungen
     * ändert. Bewusst optional — Bestandsmieter haben keinen Wert, das Feld bleibt dann leer.
     */
    @PositiveOrZero(message = "Akonto pro Monat must not be negative")
    @Column(name = "akonto_pro_monat", precision = 10, scale = 2)
    private BigDecimal akontoProMonat;

    /**
     * IDs der zugeordneten Einheiten (Wohnung und/oder Ladestation(en)).
     *
     * <p><b>Nicht persistiert:</b> Die Zuordnung liegt in {@link MieterEinheit}. Das Feld ist der
     * Transport zum und vom Client — {@code MieterService} fuellt es beim Lesen und schreibt es
     * beim Speichern. Wer Mieter an {@code MieterService} vorbei laedt, erhaelt eine leere Liste.
     */
    @Transient
    private List<Long> einheitIds = new ArrayList<>();

    public Mieter() {
    }

    public Mieter(String name, LocalDate mietbeginn, Long einheitId) {
        this.name = name;
        this.mietbeginn = mietbeginn;
        this.einheitIds = new ArrayList<>(List.of(einheitId));
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getOrgId() {
        return orgId;
    }

    public void setOrgId(Long orgId) {
        this.orgId = orgId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getZusatz() {
        return zusatz;
    }

    public void setZusatz(String zusatz) {
        this.zusatz = zusatz;
    }

    public String getStrasse() {
        return strasse;
    }

    public void setStrasse(String strasse) {
        this.strasse = strasse;
    }

    public String getPlz() {
        return plz;
    }

    public void setPlz(String plz) {
        this.plz = plz;
    }

    public String getOrt() {
        return ort;
    }

    public void setOrt(String ort) {
        this.ort = ort;
    }

    public LocalDate getMietbeginn() {
        return mietbeginn;
    }

    public void setMietbeginn(LocalDate mietbeginn) {
        this.mietbeginn = mietbeginn;
    }

    public LocalDate getMietende() {
        return mietende;
    }

    public void setMietende(LocalDate mietende) {
        this.mietende = mietende;
    }

    public BigDecimal getAkontoProMonat() {
        return akontoProMonat;
    }

    public void setAkontoProMonat(BigDecimal akontoProMonat) {
        this.akontoProMonat = akontoProMonat;
    }

    public List<Long> getEinheitIds() {
        return einheitIds;
    }

    public void setEinheitIds(List<Long> einheitIds) {
        this.einheitIds = einheitIds != null ? einheitIds : new ArrayList<>();
    }

    @Override
    public String toString() {
        return "Mieter{id=" + id + ", orgId=" + orgId + ", name='" + name + "', zusatz='" + zusatz +
               "', strasse='" + strasse +
               "', plz='" + plz + "', ort='" + ort + "', mietbeginn=" + mietbeginn +
               ", mietende=" + mietende + ", akontoProMonat=" + akontoProMonat +
               ", einheitIds=" + einheitIds + "}";
    }
}
