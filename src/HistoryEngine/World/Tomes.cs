using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Writes the contents of a tome from history that already exists when it is made.
/// </summary>
/// <remarks>
/// <para><b>A book is a historical snapshot.</b> Text is composed once and stored on the artifact,
/// rather than reconstructed during export. A chronicle written during a war therefore says the
/// outcome was uncertain even when the final export knows how that war ended.</para>
///
/// <para><b>Subject before prose.</b> The generator first chooses among kinds for which the town
/// has real material: its rulers, commanders, treasures, faith, or its own annals. Only then does
/// it choose a subject and write sections from entity state. The independent artifact-id stream
/// makes richer contents unable to perturb whether another town creates an artifact that year.</para>
///
/// <para>Religious rites and teachings are invented, because no event can record a doctrine, but
/// they are keyed to the faith's character rather than to the book. Two codices of one religion
/// therefore agree about its gods, its sins and its observance instead of inventing a fresh
/// religion each time.</para>
/// </remarks>
public static class Tomes
{
    /// <summary>Additional settlements that can receive one work before it ceases to be scarce.</summary>
    private const int MaximumCopies = 5;

    /// <summary>How many books one settlement can hold before it stops adding to them.</summary>
    /// <remarks>
    /// Deliberately not <c>ArtifactSystem</c>'s treasury limit, and deliberately much larger. The
    /// treasury cap answers "how many objects can a town be famous for", which is a real question
    /// about fame; a library answers a different one, about how much writing a place can afford
    /// to keep. Sharing the first number capped a realm's entire literary output at three works
    /// from its capital, for ever.
    /// </remarks>
    public const int LibraryLimit = 12;

    /// <summary>How far a later scribe may misremember an event, in years, at no learning.</summary>
    private const int MemoryDriftYears = 12;

    private sealed class CampaignRecord
    {
        public CampaignRecord(Figure figure, War war)
        {
            Figure = figure;
            War = war;
            Battles = new List<Battle>();
        }

        public Figure Figure { get; }
        public War War { get; }
        public List<Battle> Battles { get; }
    }

    private sealed record CopyRoute(Settlement Source, Settlement Destination, double Score);

    /// <summary>
    /// Chance that a copy bound where gold is beaten is illuminated, for a work of no faith.
    /// </summary>
    /// <remarks>
    /// Illumination was paid for, not a property of the workshop: the same house turned out
    /// working texts for its own readers and gilded presentation copies for a patron. A religious
    /// work adds <see cref="ReligiousIllumination"/>, because the altar book is the one a house
    /// gilded first. See the decision log for #273.
    /// </remarks>
    private const double IlluminationChance = 0.20;

    /// <summary>What a religious work adds to <see cref="IlluminationChance"/>.</summary>
    private const double ReligiousIllumination = 0.20;

    /// <summary>Composes one tome from facts known in <paramref name="year"/>.</summary>
    public static TomeContents Compose(
        WorldState world,
        Settlement settlement,
        Civilization civilization,
        EntityId artifactId,
        int year,
        Figure? patron = null,
        TomeContentKind? requested = null,
        EntityId requestedSubject = default,
        EntityId requestedContext = default)
    {
        IRng rng = world.Root.Fork("tome.contents", artifactId.ToDiscriminator());

        List<Figure> figures = NotableFigures(world, civilization, year);
        List<CampaignRecord> campaigns = Campaigns(world, civilization, year);
        List<Artifact> artifacts = ArtifactSubjects(world, settlement, civilization, year);
        Religion? religion = ReligionAt(world, settlement, year);
        List<HolySite> dedications = DedicationSubjects(world, settlement, year);
        double learning = Scholarliness(world, civilization, patron);

        TomeContents contents = requested is TomeContentKind kind
            ? Requested(
                world, settlement, civilization, rng, year, learning, kind,
                requestedSubject, requestedContext, figures, campaigns, artifacts, religion, dedications)
            : Choose(
                world, settlement, civilization, rng, year, learning, figures, campaigns,
                artifacts, religion, dedications);

        contents.CopyLimit = CopyLimit(world, settlement, civilization, artifactId, contents.Kind, patron);

        // The kinds of work a reading of the sky is actually entered in, and the only way one
        // outlives the person who made it. A biography of a general is not how a realm comes by a
        // comet's period.
        if (Registers(contents.Kind))
        {
            ClaimTransmission.Compose(world, contents, civilization.Id, year);
        }

        return contents;
    }

    /// <summary>
    /// Continues local and realm chronicles when enough has happened since they were last opened.
    /// </summary>
    /// <remarks>
    /// The engine's own event log is append-only. These are the in-world books: a later court
    /// adds a dated gathering of recent entries rather than rewriting what an earlier scribe set
    /// down, so a reader can see both the original account and the update.
    /// </remarks>
    public static void Revise(WorldState world, int year)
    {
        foreach (Artifact artifact in world.Artifacts)
        {
            TomeContents? contents = artifact.TomeContents;
            if (contents is null
                || !artifact.IsExtant
                || contents.Kind is not (TomeContentKind.Annals or TomeContentKind.RealmChronicle))
            {
                continue;
            }

            int last = Math.Max(artifact.CreatedYear, contents.LatestYear);
            if (year < last + 12) continue;

            IRng rng = world.Root
                .Fork("tome.revise", artifact.Id.ToDiscriminator())
                .Fork("year", year);

            if (!world.Settlements.Contains(artifact.HolderId)
                || !world.Settlements[artifact.HolderId].IsActive)
            {
                continue;
            }

            Settlement seat = world.Settlements[artifact.HolderId];
            if (!world.Civilizations.Contains(seat.CivilizationId)) continue;

            Civilization civilization = world.Civilizations[seat.CivilizationId];
            Figure? patron = LivingPatron(world, civilization, artifact);
            double learning = Scholarliness(world, civilization, patron);
            if (!rng.Chance(0.10 + (learning * 0.18))) continue;

            TomeSection? continuation = Continuation(
                world, contents, last, year, rng, learning);
            if (continuation is null) continue;

            contents.Continue(continuation);

            // A later scribe enters what the realm holds now. This is how a claim outlives its
            // author: the annals a court keeps are the register, and a continuation is a court
            // writing down a reading whose claimant may already be dead.
            ClaimTransmission.Compose(world, contents, civilization.Id, year);

            world.Chronicle.Record(
                year,
                EventKind.ArtifactRevised,
                artifact.Id,
                obj: patron?.Id ?? EntityId.None,
                location: seat.Id);
        }
    }

    /// <summary>
    /// A ruler, high priest, house, scribe or merchant may pay for a particular work this year.
    /// </summary>
    /// <remarks>
    /// <para><b>Not only a capital.</b> A court is the best-funded place to have something
    /// written, not the only one: a monastery keeps a scriptorium, a market town keeps accounts
    /// and itineraries, and both existed in this model already — they were consulted about how
    /// far a finished work travels and never about whether one could be written. Every town of
    /// the tier is now asked, and what it can bring to the question decides how often it says
    /// yes: <see cref="WritingAppetite"/> reads the scriptorium and the trade the place lives by,
    /// which is a ground the export can name.</para>
    ///
    /// <para><b>And somebody there has to pay for it.</b> Away from the seat the patron must be a
    /// person of that town, which is the throttle that keeps the ceiling honest — a farming town
    /// with no scribe, no merchant and no house does not write a book merely because it was
    /// asked. The court's own patrons stay realm-wide, since the court sits at the seat by
    /// definition.</para>
    /// </remarks>
    public static void Commission(WorldState world, int year)
    {
        // One pass over the living, rather than one per town: the patron lookup used to be a
        // scan of every figure per realm, and asking it per settlement instead would multiply
        // that by the number of towns in the world for every year of it.
        Dictionary<(EntityId Town, Occupation Trade), Figure> residents = Townsfolk(world, year);

        foreach (Civilization civilization in world.ActiveCivilizations())
        {
            foreach (Settlement town in world.ActiveSettlementsOf(civilization))
            {
                if (town.Tier < SettlementTier.Town) continue;

                double appetite = WritingAppetite(world, town, residents);
                if (appetite <= 0.0) continue;

                // A library, not a treasury. What a town already holds in objects is no longer
                // any of this decision's business.
                if (Treasures.HoldingsOf(world, town.Id).Books >= LibraryLimit) continue;

                IRng rng = world.Root.Fork("tome.commission", town.Id.ToDiscriminator())
                    .Fork("year", year);

                // A throne is a patron only where the throne is. Everywhere else the same four
                // remain, so a town's writing is still explained by who lived in it.
                PatronKind who = town.IsCapital
                    ? rng.NextInt(5) switch
                    {
                        0 => PatronKind.Priest,
                        1 => PatronKind.House,
                        2 => PatronKind.Scribe,
                        3 => PatronKind.Merchant,
                        _ => PatronKind.Ruler,
                    }
                    : rng.NextInt(4) switch
                    {
                        0 => PatronKind.Priest,
                        1 => PatronKind.House,
                        2 => PatronKind.Scribe,
                        _ => PatronKind.Merchant,
                    };

                TryCommission(world, civilization, town, year, rng.Fork("patron"), who, appetite, residents);
            }
        }
    }

    /// <summary>
    /// How much of a court's appetite for having something written a town can muster.
    /// </summary>
    /// <remarks>
    /// A seat pays a scribe for years out of a treasury; nowhere else can. A monastery comes
    /// closest, because copying is already the ordinary work of the house; a trade or craft town
    /// comes next, because it keeps writing for its own reasons and a patron there has somewhere
    /// to have the work done. So does a town that simply has somebody in letters living in it,
    /// which is the case nearly every town in a world falls under — almost everything above a
    /// village farms, so a rule reading only the specialization would have widened the franchise
    /// on paper and left it a capital's privilege in fact.
    ///
    /// A town with none of these is not refused a book — it can still make one through
    /// <c>ArtifactSystem</c>, which is a place making what a place makes — it is merely not
    /// somewhere a work gets commissioned on a subject.
    /// </remarks>
    private static double WritingAppetite(
        WorldState world,
        Settlement town,
        Dictionary<(EntityId Town, Occupation Trade), Figure> residents)
    {
        if (town.IsCapital) return 1.0;
        if (HasScriptorium(world, town)) return 0.5;
        if (IsBookHub(world, town)) return 0.2;
        return residents.ContainsKey((town.Id, Occupation.Scribe)) ? 0.2 : 0.0;
    }

    /// <summary>
    /// The person of each trade a town could look to this year, keyed by town and trade.
    /// </summary>
    /// <remarks>
    /// Lowest id wins, matching what the realm-wide lookup did before there was more than one
    /// place to ask. Built once a year and read by every town in it.
    /// </remarks>
    private static Dictionary<(EntityId Town, Occupation Trade), Figure> Townsfolk(
        WorldState world, int year)
    {
        var found = new Dictionary<(EntityId, Occupation), Figure>();

        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.ResidenceSettlementId.IsNone) continue;
            if (figure.AgeIn(year) < Succession.MajorityAge) continue;

            var key = (figure.ResidenceSettlementId, figure.Occupation);
            if (found.TryGetValue(key, out Figure? standing)
                && standing.Id.CompareTo(figure.Id) <= 0)
            {
                continue;
            }

            found[key] = figure;
        }

        return found;
    }

    private static TomeContents Choose(
        WorldState world,
        Settlement settlement,
        Civilization civilization,
        IRng rng,
        int year,
        double learning,
        List<Figure> figures,
        List<CampaignRecord> campaigns,
        List<Artifact> artifacts,
        Religion? religion,
        List<HolySite> dedications)
    {
        var possible = new List<TomeContentKind>(6);
        if (figures.Count > 0) possible.Add(TomeContentKind.Biography);
        if (campaigns.Count > 0) possible.Add(TomeContentKind.Campaign);
        if (Travellers(figures, year).Count > 0) possible.Add(TomeContentKind.Itinerary);

        if (religion is not null)
        {
            possible.Add(TomeContentKind.ReligiousRite);
            possible.Add(TomeContentKind.ReligiousTeaching);
        }

        possible.Add(TomeContentKind.Annals);

        TomeContentKind kind;
        if (dedications.Count > 0 && rng.Fork("dedication").Chance(0.10))
        {
            kind = TomeContentKind.Dedication;
        }
        else if (religion is not null && rng.Fork("cosmology").Chance(0.08 + (learning * 0.08)))
        {
            kind = TomeContentKind.Cosmology;
        }
        else if (rng.Fork("realm").Chance(0.12))
        {
            kind = TomeContentKind.RealmChronicle;
        }
        else if (artifacts.Count > 0 && rng.Fork("artifact-history").Chance(0.10 + (learning * 0.08)))
        {
            kind = TomeContentKind.ArtifactHistory;
        }
        else
        {
            kind = rng.Pick(possible);
        }

        return Write(
            world, settlement, civilization, rng, year, learning, kind,
            EntityId.None, EntityId.None, figures, campaigns, artifacts, religion, dedications);
    }

    private static TomeContents Requested(
        WorldState world,
        Settlement settlement,
        Civilization civilization,
        IRng rng,
        int year,
        double learning,
        TomeContentKind kind,
        EntityId subject,
        EntityId context,
        List<Figure> figures,
        List<CampaignRecord> campaigns,
        List<Artifact> artifacts,
        Religion? religion,
        List<HolySite> dedications) =>
        Write(
            world, settlement, civilization, rng, year, learning, kind,
            subject, context, figures, campaigns, artifacts, religion, dedications);

    private static TomeContents Write(
        WorldState world,
        Settlement settlement,
        Civilization civilization,
        IRng rng,
        int year,
        double learning,
        TomeContentKind kind,
        EntityId subject,
        EntityId context,
        List<Figure> figures,
        List<CampaignRecord> campaigns,
        List<Artifact> artifacts,
        Religion? religion,
        List<HolySite> dedications)
    {
        return kind switch
        {
            TomeContentKind.Biography when PickFigure(world, rng, subject, figures) is Figure figure
                => Biography(world, figure, year, rng, learning),
            TomeContentKind.Campaign when PickCampaign(world, rng, subject, context, campaigns) is CampaignRecord campaign
                => Campaign(world, campaign, year, rng, learning),
            TomeContentKind.ArtifactHistory when PickTreasure(world, rng, subject, artifacts) is Artifact treasure
                => ArtifactHistory(world, treasure, year),
            TomeContentKind.ReligiousRite when religion is not null
                => ReligiousRite(world, religion, year),
            TomeContentKind.ReligiousTeaching when religion is not null
                => ReligiousTeaching(world, religion, year),
            TomeContentKind.Cosmology when religion is not null
                => Cosmology(world, religion, year, rng, learning),
            TomeContentKind.Dedication when PickDedication(world, rng, subject, dedications) is HolySite site
                => Dedication(world, site, year),
            TomeContentKind.Itinerary when PickTraveller(world, rng, subject, figures, year) is Figure traveller
                => Itinerary(world, traveller, year),
            TomeContentKind.RealmChronicle
                => RealmChronicle(world, civilization, year, rng, learning),
            _ => Annals(world, settlement, civilization, year),
        };
    }

    /// <summary>
    /// Gives one written work a chance to acquire one additional settlement copy this year.
    /// </summary>
    /// <remarks>
    /// <para>The ceiling is fixed when the work is composed. Most reproducible works allow one or
    /// two copies; a long tail reaches four, while some remain unique. The annual step is separate:
    /// a work with wide potential still needs years and a real route before that potential is met.</para>
    ///
    /// <para>Copies are records attached to the work, not new artifacts. The original can be
    /// looted or lost without multiplying the world's inventory of famous objects, while a copy in
    /// an active settlement can still serve as the exemplar for the next one.</para>
    ///
    /// <para><b>Only where a binder can be reached (#273).</b> An exemplar is copied from a town
    /// that keeps binders or is one live route from one; anywhere else the book is kept and not
    /// reproduced (see <see cref="Copying"/>). Where the binder's town also beats gold, a copy may
    /// be illuminated, and the copy and its event say so.</para>
    /// </remarks>
    public static void Distribute(WorldState world, int year)
    {
        // Who binds for whom, asked once a year per town and only for towns holding an exemplar.
        // Looked up, never enumerated.
        var binders = new Dictionary<EntityId, Settlement?>();

        foreach (Artifact artifact in world.Artifacts)
        {
            TomeContents? contents = artifact.TomeContents;
            if (contents is null
                || contents.CopyLimit <= contents.Copies.Count
                || year <= artifact.CreatedYear)
            {
                continue;
            }

            IRng rng = world.Root
                .Fork("tome.distribution", artifact.Id.ToDiscriminator())
                .Fork("year", year);

            List<Settlement> exemplars = Sources(world, artifact, contents);
            List<Settlement> copying = Copying(world, exemplars, binders);
            if (copying.Count == 0 || !rng.Chance(AnnualCopyChance(world, contents, copying))) continue;

            List<CopyRoute> routes = Routes(world, contents, exemplars, copying, rng);
            if (routes.Count == 0) continue;

            CopyRoute route = routes[0];
            Settlement binder = binders[route.Source.Id]!;
            bool illuminated = Illuminates(world, artifact, contents, binder, year);
            contents.CopyTo(year, route.Destination.Id, route.Source.Id, illuminated);

            world.Chronicle.Record(
                year,
                EventKind.ArtifactCopied,
                artifact.Id,
                obj: route.Source.Id,
                location: route.Destination.Id,
                data: illuminated ? Chronicle.Data(("manner", IlluminatedManner)) : null);
        }
    }

    /// <summary>How the chronicle names an illuminated copy: "…, illuminated in gold and colour".</summary>
    internal const string IlluminatedManner = "illuminated in gold and colour";

    /// <summary>
    /// The towns holding an exemplar that a binder can be fetched to, in the order they were found.
    /// </summary>
    /// <remarks>
    /// <para><b>A scribe copies; a binder makes the book (#273).</b> Quires of parchment have to be
    /// ruled, written, sewn and boarded, and the last two are a learned trade
    /// (<see cref="Crafts.IsLearned"/>). A town whose exemplar has no binder within reach keeps its
    /// book and reproduces none of it: the work can still be copied from elsewhere, and from here
    /// once a binder arrives.</para>
    ///
    /// <para><b>Within reach is the same one route a craft's material travels</b>
    /// (<see cref="Crafts"/>'s supply hops): the town's own binders, or a town one live road away
    /// that keeps them. Two would make every connected town a bindery's customer.</para>
    /// </remarks>
    private static List<Settlement> Copying(
        WorldState world, IReadOnlyList<Settlement> exemplars, Dictionary<EntityId, Settlement?> binders)
    {
        var copying = new List<Settlement>(exemplars.Count);
        foreach (Settlement exemplar in exemplars)
        {
            if (!binders.TryGetValue(exemplar.Id, out Settlement? binder))
            {
                binder = BinderFor(world, exemplar);
                binders[exemplar.Id] = binder;
            }

            if (binder is not null) copying.Add(exemplar);
        }

        return copying;
    }

    /// <summary>
    /// The town whose binders would make a copy for a scribe working here, or null if none is in
    /// reach: this town first, then its live routes in route id order.
    /// </summary>
    internal static Settlement? BinderFor(WorldState world, Settlement town)
    {
        if (Crafts.Supports(world, town, Craft.Bookbinder)) return town;

        foreach (TradeRoute route in TradeRoutes.From(world, town.Id))
        {
            EntityId otherId = route.Other(town.Id);
            if (otherId.IsNone || otherId == town.Id || !world.Settlements.Contains(otherId)) continue;

            Settlement other = world.Settlements[otherId];
            if (other.IsActive && Crafts.Supports(world, other, Craft.Bookbinder)) return other;
        }

        return null;
    }

    /// <summary>
    /// Whether this copy is illuminated: bound where gold is beaten, and paid for.
    /// </summary>
    /// <remarks>
    /// <para><b>A sister craft, asked rather than invented.</b> Gold leaf is a goldsmith's work,
    /// so a binder's town that keeps goldsmiths (<see cref="Crafts.Supports"/>, the knowing
    /// included) is the only place a copy can be gilded. Everywhere else every copy is a working
    /// text, which is most copies, and the reason some are treasures.</para>
    ///
    /// <para>On its own fork keyed on the work and the year, so whether a copy is gilded moves no
    /// other stream and cannot change where or whether it was made.</para>
    /// </remarks>
    private static bool Illuminates(
        WorldState world, Artifact artifact, TomeContents contents, Settlement binder, int year)
    {
        if (!Crafts.Supports(world, binder, Craft.Goldsmith)) return false;

        double chance = IlluminationChance + (IsReligious(contents.Kind) ? ReligiousIllumination : 0.0);
        return world.Root
            .Fork("tome.illumination", artifact.Id.ToDiscriminator())
            .Fork("year", year)
            .Chance(chance);
    }

    /// <summary>
    /// Destroys the settlement copies a town was keeping, at the odds of whatever happened to it.
    /// </summary>
    /// <remarks>
    /// <para><b>Nothing here is a hazard for books.</b> This is called by the sack, the fire and
    /// the abandonment that were already going to happen, in the same year and for the same
    /// reason a treasury loses what it was holding. A book is simply among what a town loses,
    /// and no copy is ever rolled against on its own account.</para>
    ///
    /// <para><b>The odds belong to the event.</b> A sacked town does not certainly lose its
    /// library and a town nobody lives in any more does not keep one, so the caller says what
    /// surviving is worth; at <paramref name="survival"/> of zero nothing is drawn at all, which
    /// keeps an abandonment out of the sack's random stream.</para>
    ///
    /// <para>Without this a claim could only be lost by its author dying. Every copy ever made
    /// survived every war, which made writing a reading down the end of its story rather than the
    /// middle of it.</para>
    /// </remarks>
    public static void LoseCopies(
        WorldState world, Settlement place, int year, string cause, double survival, IRng rng) =>
        Destroy(world, place, year, cause, survival, rng);

    /// <summary>Destroys every copy a town was keeping, for an event nothing survives.</summary>
    public static void LoseCopies(WorldState world, Settlement place, int year, string cause) =>
        Destroy(world, place, year, cause, 0.0, null);

    private static void Destroy(
        WorldState world, Settlement place, int year, string cause, double survival, IRng? rng)
    {
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is not TomeContents contents) continue;
            if (!HasSurvivingCopyAt(contents, place.Id)) continue;
            if (survival > 0.0 && rng is not null && rng.Chance(survival)) continue;

            contents.LoseCopyAt(place.Id, year, cause);

            world.Chronicle.Record(
                year,
                EventKind.ArtifactCopyLost,
                artifact.Id,
                location: place.Id,
                data: Chronicle.Data(("cause", cause)));
        }
    }

    /// <summary>How far this particular work can spread, separate from how quickly it does so.</summary>
    private static int CopyLimit(
        WorldState world,
        Settlement settlement,
        Civilization civilization,
        EntityId artifactId,
        TomeContentKind kind,
        Figure? patron)
    {
        CultureValues values = world.CultureOf(civilization).Values;
        IRng rng = world.Root.Fork("tome.circulation", artifactId.ToDiscriminator());
        double learning = Scholarliness(world, civilization, patron);

        double eligibility = 0.62
            + (values.Tradition * 0.10)
            + (values.Mercantile * 0.08)
            + (learning * 0.08);

        if (IsReligious(kind)) eligibility += 0.08;
        if (IsBookHub(world, settlement)) eligibility += 0.06;
        if (HasScriptorium(world, settlement)) eligibility += 0.10;
        if (settlement.Tier == SettlementTier.City) eligibility += 0.04;
        if (settlement.IsCapital) eligibility += 0.03;
        if (KnowsByWriting(world, settlement)) eligibility += 0.06;

        if (!rng.Chance(DetMath.Clamp(eligibility, 0.50, 0.92))) return 0;

        int limit = 1;
        if (rng.Chance(0.48 + (values.Mercantile * 0.12))) limit++;
        if (rng.Chance(0.18 + (values.Tradition * 0.12))) limit++;
        if (rng.Chance(0.05 + (IsReligious(kind) ? 0.05 : 0.0))) limit++;
        if (HasScriptorium(world, settlement) && rng.Chance(0.45 + (learning * 0.25))) limit++;
        if (patron is not null && patron.Disposition.Values.Learning >= 0.72 && rng.Chance(0.40))
        {
            limit++;
        }

        return Math.Min(limit, MaximumCopies);
    }

    /// <summary>Current settlements from which a scribe could inspect an exemplar.</summary>
    private static List<Settlement> Sources(
        WorldState world, Artifact artifact, TomeContents contents)
    {
        var sources = new List<Settlement>();

        if (artifact.IsExtant
            && !artifact.HolderId.IsNone
            && world.Settlements.Contains(artifact.HolderId)
            && world.Settlements[artifact.HolderId].IsActive)
        {
            sources.Add(world.Settlements[artifact.HolderId]);
        }

        foreach (TomeCopy copy in contents.Copies)
        {
            if (!copy.IsExtant || !world.Settlements.Contains(copy.SettlementId)) continue;

            Settlement settlement = world.Settlements[copy.SettlementId];
            if (settlement.IsActive && !ContainsSettlement(sources, settlement.Id))
            {
                sources.Add(settlement);
            }
        }

        return sources;
    }

    private static double AnnualCopyChance(
        WorldState world, TomeContents contents, IReadOnlyList<Settlement> sources)
    {
        double chance = 0.13 + (IsReligious(contents.Kind) ? 0.03 : 0.0);

        foreach (Settlement source in sources)
        {
            if (IsBookHub(world, source)) chance += 0.04;
            if (HasScriptorium(world, source)) chance += 0.06;
            if (source.IsCapital) chance += 0.02;
            if (source.Tier == SettlementTier.City) chance += 0.02;
            if (chance >= 0.32) break;
        }

        return DetMath.Clamp(chance, 0.10, 0.32);
    }

    /// <summary>Reachable destinations, strongest historical route first.</summary>
    /// <remarks>
    /// Every town already holding the work is passed as <paramref name="exemplars"/> so none of
    /// them is offered a second copy; only the ones a binder can reach are
    /// <paramref name="sources"/> a copy can come from.
    /// </remarks>
    private static List<CopyRoute> Routes(
        WorldState world,
        TomeContents contents,
        IReadOnlyList<Settlement> exemplars,
        IReadOnlyList<Settlement> sources,
        IRng rng)
    {
        var routes = new List<CopyRoute>();

        foreach (Settlement destination in world.Settlements)
        {
            if (!destination.IsActive
                || destination.Tier < SettlementTier.Town
                || ContainsSettlement(exemplars, destination.Id)
                || HasCopyAt(contents, destination.Id))
            {
                continue;
            }

            CopyRoute? best = null;
            foreach (Settlement source in sources)
            {
                double distance = world.Distance(source.X, source.Z, destination.X, destination.Z);
                bool sameRealm = source.CivilizationId == destination.CivilizationId;
                bool faithRoute = IsReligious(contents.Kind)
                    && source.ReligionId == contents.SubjectId
                    && destination.ReligionId == contents.SubjectId
                    && distance <= Diplomacy.ContactRange * 1.5;
                TradeRoute? tradeRoute = TradeRoutes.Between(world, source.Id, destination.Id);

                if (!sameRealm && !faithRoute && tradeRoute is null) continue;

                double score = (sameRealm ? 4.0 : 0.0)
                    + (faithRoute ? 3.0 : 0.0)
                    + (tradeRoute is not null ? 1.0 + tradeRoute.Traffic : 0.0)
                    + (destination.Tier == SettlementTier.City ? 0.7 : 0.0)
                    + (destination.IsCapital ? 0.4 : 0.0)
                    + (IsBookHub(world, destination) ? 0.5 : 0.0)
                    + (HasScriptorium(world, destination) ? 0.8 : 0.0)
                    + (1.0 - DetMath.InverseLerp(
                        0.0, Diplomacy.ContactRange * 1.5, distance))
                    + rng.NextDouble(0.0, 0.35);

                var route = new CopyRoute(source, destination, score);
                if (best is null
                    || route.Score > best.Score
                    || (route.Score == best.Score && route.Source.Id.CompareTo(best.Source.Id) < 0))
                {
                    best = route;
                }
            }

            if (best is not null) routes.Add(best);
        }

        routes.Sort(static (a, b) =>
        {
            int score = b.Score.CompareTo(a.Score);
            return score != 0 ? score : a.Destination.Id.CompareTo(b.Destination.Id);
        });

        return routes;
    }

    private static bool HasCopyAt(TomeContents contents, EntityId settlementId)
    {
        foreach (TomeCopy copy in contents.Copies)
        {
            if (copy.SettlementId == settlementId) return true;
        }

        return false;
    }

    /// <summary>Whether this town is still keeping a copy of this work that could be destroyed.</summary>
    private static bool HasSurvivingCopyAt(TomeContents contents, EntityId settlementId)
    {
        foreach (TomeCopy copy in contents.Copies)
        {
            if (copy.SettlementId == settlementId && copy.IsExtant) return true;
        }

        return false;
    }

    private static bool ContainsSettlement(IReadOnlyList<Settlement> settlements, EntityId id)
    {
        foreach (Settlement settlement in settlements)
        {
            if (settlement.Id == id) return true;
        }

        return false;
    }

    /// <summary>
    /// Whether a work of this kind is the sort of book a realm's readings get entered in.
    /// </summary>
    /// <remarks>
    /// An account of the heavens, plainly. Annals and a realm chronicle for the same reason a
    /// comet is in the annals of every world that kept any: the register a claim rests on is the
    /// register a claim is written into. Nothing else carries one.
    /// </remarks>
    private static bool Registers(TomeContentKind kind) =>
        kind is TomeContentKind.Cosmology
            or TomeContentKind.Annals
            or TomeContentKind.RealmChronicle;

    private static bool IsReligious(TomeContentKind kind) =>
        kind is TomeContentKind.ReligiousRite
            or TomeContentKind.ReligiousTeaching
            or TomeContentKind.Cosmology
            or TomeContentKind.Dedication;

    private static bool IsBookHub(WorldState world, Settlement settlement) =>
        settlement.Specialization is SettlementSpecialization.Trade
            or SettlementSpecialization.Crafts
            or SettlementSpecialization.Shrine
        || HasScriptorium(world, settlement);

    /// <summary>A monastery at or beside this town, where copying is ordinary work.</summary>
    public static bool HasScriptorium(WorldState world, Settlement settlement) =>
        ScriptoriumAt(world, settlement) is not null;

    /// <summary>
    /// The monastery that makes this town a place to fetch copies from, if there is one.
    /// </summary>
    /// <remarks>
    /// The same question <see cref="HasScriptorium"/> asks, answered with the house rather than
    /// with a yes. A scribe sent for copies is sent to a particular monastery and the chronicle
    /// should be able to name it; every caller that only wants the yes goes through the predicate
    /// above, which is now one line over this.
    /// </remarks>
    public static HolySite? ScriptoriumAt(WorldState world, Settlement settlement)
    {
        foreach (HolySite site in world.HolySites)
        {
            if (site.Kind != HolySiteKind.Monastery || site.FoundedYear > world.Now.Year)
            {
                continue;
            }

            if (site.SettlementId == settlement.Id) return site;
            if (site.SettlementId.IsNone && site.RegionId == settlement.RegionId) return site;
        }

        return null;
    }

    private static bool KnowsByWriting(WorldState world, Settlement settlement)
    {
        if (settlement.ReligionId.IsNone || !world.Religions.Contains(settlement.ReligionId))
        {
            return false;
        }

        return world.Religions[settlement.ReligionId].Character.Dogma == DogmaEmphasis.Knowledge;
    }

    private enum PatronKind
    {
        Ruler = 0,
        Priest = 1,
        House = 2,
        Scribe = 3,
        Merchant = 4,
    }

    /// <summary>
    /// Who in this town would pay for a work of this sort, if anybody would.
    /// </summary>
    /// <remarks>
    /// At a seat these are the realm's people — the court, the high priest and the ruling house
    /// all sit there, and asking the town for them would only find them again by a longer road.
    /// Anywhere else the patron is a resident, which is both the honest answer and the reason the
    /// wider franchise does not turn every town of the tier into a scriptorium.
    /// </remarks>
    private static Figure? Patron(
        WorldState world,
        Civilization civilization,
        Settlement town,
        int year,
        PatronKind who,
        Dictionary<(EntityId Town, Occupation Trade), Figure> residents)
    {
        if (town.IsCapital)
        {
            return who switch
            {
                PatronKind.Priest => Offices.HolderOf(world, civilization, OfficeKind.HighPriest),
                PatronKind.House => HouseHead(world, civilization, year),
                PatronKind.Scribe => LivingOf(world, civilization, year, Occupation.Scribe),
                PatronKind.Merchant => LivingOf(world, civilization, year, Occupation.Merchant),
                _ => LivingRuler(world, civilization),
            };
        }

        // A house away from the seat is whoever of the court lives there; the throne is not on
        // this list at all, because a ruler commissioning from a town he does not sit in is the
        // capital's decision wearing another town's name.
        Occupation trade = who switch
        {
            PatronKind.Priest => Occupation.Clergy,
            PatronKind.House => Occupation.Court,
            PatronKind.Scribe => Occupation.Scribe,
            PatronKind.Merchant => Occupation.Merchant,
            _ => Occupation.None,
        };

        return trade != Occupation.None && residents.TryGetValue((town.Id, trade), out Figure? found)
            ? found
            : null;
    }

    private static void TryCommission(
        WorldState world,
        Civilization civilization,
        Settlement seat,
        int year,
        IRng rng,
        PatronKind who,
        double appetite,
        Dictionary<(EntityId Town, Occupation Trade), Figure> residents)
    {
        Figure? patron = Patron(world, civilization, seat, year, who, residents);

        if (patron is null) return;

        double learning = patron.Disposition.Values.Learning;
        double piety = patron.Disposition.Values.Piety;
        double chance = who switch
        {
            PatronKind.Priest => 0.006 + (piety * 0.012) + (learning * 0.006),
            PatronKind.House => 0.004 + (learning * 0.008),
            PatronKind.Scribe => 0.008 + (learning * 0.016),
            PatronKind.Merchant => 0.005 + (patron.Disposition.Values.Mercantile * 0.010),
            _ => 0.005 + (learning * 0.014),
        };

        if (!rng.Chance(chance * appetite)) return;

        TomeContentKind kind;
        EntityId subject = EntityId.None;
        EntityId context = EntityId.None;

        if (who == PatronKind.Priest)
        {
            Religion? faith = ReligionAt(world, seat, year);
            List<HolySite> sites = DedicationSubjects(world, seat, year);
            if (faith is not null && rng.Chance(0.35 + (learning * 0.15)))
            {
                kind = TomeContentKind.Cosmology;
                subject = faith.Id;
            }
            else if (sites.Count > 0 && rng.Chance(0.45))
            {
                HolySite site = rng.Pick(sites);
                kind = TomeContentKind.Dedication;
                subject = site.Id;
                context = site.Description.DedicateeId;
            }
            else if (faith is not null)
            {
                kind = rng.Chance(0.5) ? TomeContentKind.ReligiousTeaching : TomeContentKind.ReligiousRite;
                subject = faith.Id;
            }
            else
            {
                return;
            }
        }
        else if (who == PatronKind.Merchant)
        {
            if (HasJourney(patron, year))
            {
                kind = TomeContentKind.Itinerary;
                subject = patron.Id;
            }
            else
            {
                kind = TomeContentKind.Biography;
                subject = patron.Id;
            }
        }
        else if (who == PatronKind.Scribe)
        {
            Figure? traveller = FirstTraveller(world, civilization, year);
            if (traveller is not null && rng.Chance(0.45))
            {
                kind = TomeContentKind.Itinerary;
                subject = traveller.Id;
            }
            else
            {
                kind = TomeContentKind.Biography;
                subject = HouseSubject(world, patron);
            }
        }
        else if (who == PatronKind.House && !patron.DynastyId.IsNone)
        {
            kind = TomeContentKind.Biography;
            subject = HouseSubject(world, patron);
        }
        else if (learning >= 0.70 && rng.Chance(0.40))
        {
            List<CampaignRecord> oldWars = Campaigns(world, civilization, year);
            if (oldWars.Count > 0 && rng.Chance(0.5))
            {
                CampaignRecord campaign = OldestCampaign(oldWars);
                kind = TomeContentKind.Campaign;
                subject = campaign.Figure.Id;
                context = campaign.War.Id;
            }
            else
            {
                kind = TomeContentKind.RealmChronicle;
                subject = civilization.Id;
            }
        }
        else if (rng.Chance(0.45) && !patron.Id.IsNone)
        {
            kind = TomeContentKind.Biography;
            subject = patron.Id;
        }
        else if (Campaigns(world, civilization, year).Count > 0 && rng.Chance(0.5))
        {
            CampaignRecord campaign = rng.Pick(Campaigns(world, civilization, year));
            kind = TomeContentKind.Campaign;
            subject = campaign.Figure.Id;
            context = campaign.War.Id;
        }
        else
        {
            kind = TomeContentKind.RealmChronicle;
            subject = civilization.Id;
        }

        EntityId preview = world.Artifacts.NextId;
        TomeContents contents = Compose(
            world, seat, civilization, preview, year, patron, kind, subject, context);

        // Patron and creator are the same person for a book and that is not the conflation this
        // milestone came to undo: a work's creator is its author, which is exactly what the scribe
        // who was asked for it is. Both are passed so the record says so in its own words.
        Treasures.Create(
            world,
            seat,
            ArtifactKind.Tome,
            patron.Id,
            IsReligious(kind) ? seat.ReligionId : EntityId.None,
            year,
            patron.Id,
            contents,
            patronId: patron.Id);
    }

    private static Figure? LivingRuler(WorldState world, Civilization civilization)
    {
        if (civilization.CurrentRulerId.IsNone || !world.Figures.Contains(civilization.CurrentRulerId))
        {
            return null;
        }

        Figure ruler = world.Figures[civilization.CurrentRulerId];
        return ruler.IsAlive ? ruler : null;
    }

    private static Figure? LivingOf(
        WorldState world, Civilization civilization, int year, Occupation occupation)
    {
        Figure? found = null;
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.CivilizationId != civilization.Id) continue;
            if (figure.AgeIn(year) < Succession.MajorityAge) continue;
            if (figure.Occupation != occupation) continue;
            if (found is null || figure.Id.CompareTo(found.Id) < 0) found = figure;
        }

        return found;
    }

    private static Figure? FirstTraveller(WorldState world, Civilization civilization, int year)
    {
        Figure? found = null;
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.CivilizationId != civilization.Id) continue;
            if (!HasJourney(figure, year)) continue;
            if (found is null || figure.Id.CompareTo(found.Id) < 0) found = figure;
        }

        return found;
    }

    private static Figure? LivingPatron(WorldState world, Civilization civilization, Artifact artifact)
    {
        if (!artifact.OwnerId.IsNone
            && world.Figures.Contains(artifact.OwnerId)
            && world.Figures[artifact.OwnerId].IsAlive)
        {
            return world.Figures[artifact.OwnerId];
        }

        return LivingRuler(world, civilization);
    }

    private static Figure? HouseHead(WorldState world, Civilization civilization, int year)
    {
        if (civilization.RulingDynastyId.IsNone
            || !world.Dynasties.Contains(civilization.RulingDynastyId))
        {
            return null;
        }

        Dynasty house = world.Dynasties[civilization.RulingDynastyId];
        Figure? eldest = null;
        foreach (EntityId id in house.MemberIds)
        {
            if (!world.Figures.Contains(id)) continue;
            Figure member = world.Figures[id];
            if (!member.IsAlive || member.AgeIn(year) < Succession.MajorityAge) continue;
            if (member.Id == civilization.CurrentRulerId) continue;
            if (eldest is null || member.BirthYear < eldest.BirthYear) eldest = member;
        }

        return eldest;
    }

    private static EntityId HouseSubject(WorldState world, Figure patron)
    {
        if (!world.Dynasties.Contains(patron.DynastyId)) return patron.Id;

        EntityId founder = world.Dynasties[patron.DynastyId].FounderId;
        return world.Figures.Contains(founder) ? founder : patron.Id;
    }

    private static CampaignRecord OldestCampaign(List<CampaignRecord> campaigns)
    {
        CampaignRecord oldest = campaigns[0];
        foreach (CampaignRecord campaign in campaigns)
        {
            if (campaign.War.StartYear < oldest.War.StartYear) oldest = campaign;
        }

        return oldest;
    }

    private static TomeSection? Continuation(
        WorldState world,
        TomeContents contents,
        int since,
        int year,
        IRng rng,
        double learning)
    {
        EntityId subject = contents.SubjectId;
        var entries = new List<HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year <= since || entry.Year > year) continue;
            if (!entry.References().Contains(subject)) continue;
            entries.Add(entry);
        }

        if (entries.Count == 0) return null;

        int first = Math.Max(0, entries.Count - 4);
        var lines = new List<string>();
        var refs = new List<EntityId> { subject };

        int i = first;
        while (i < entries.Count)
        {
            int at = entries[i].Year;
            var clauses = new List<string>();
            bool uncertain = false;

            while (i < entries.Count && entries[i].Year == at)
            {
                HistoryEvent entry = entries[i];
                clauses.Add(world.Narrate(entry));
                refs.AddRange(entry.References());
                if (Misremembers(rng, learning, year - entry.Year)) uncertain = true;
                i++;
            }

            string line = at.ToString(CultureInfo.InvariantCulture) + ": " + string.Join(" ", clauses);
            if (uncertain) line += " The later hand is uncertain of the lesser names.";
            lines.Add(line);
        }

        return Section(
            "Continuation, " + year.ToString(CultureInfo.InvariantCulture),
            string.Join(" ", lines),
            refs) with { Year = year };
    }

    private static double Scholarliness(WorldState world, Civilization civilization, Figure? patron)
    {
        double court = world.ValuesFor(civilization).Learning;
        return patron is null
            ? court
            : DetMath.Clamp01((court * 0.45) + (patron.Disposition.Values.Learning * 0.55));
    }

    private static bool Misremembers(IRng rng, double learning, int age)
    {
        if (age < 25) return false;

        double fidelity = 0.58 + (learning * 0.38) - (Math.Min(age, 180) * 0.0018);
        return !rng.Fork("memory", age).Chance(DetMath.Clamp(fidelity, 0.22, 0.92));
    }

    private static Figure? PickFigure(
        WorldState world, IRng rng, EntityId subject, List<Figure> figures)
    {
        if (!subject.IsNone && world.Figures.Contains(subject)) return world.Figures[subject];
        return figures.Count == 0 ? null : rng.Pick(figures);
    }

    private static Figure? PickTraveller(
        WorldState world, IRng rng, EntityId subject, List<Figure> figures, int year)
    {
        if (!subject.IsNone && world.Figures.Contains(subject) && HasJourney(world.Figures[subject], year))
        {
            return world.Figures[subject];
        }

        List<Figure> travellers = Travellers(figures, year);
        return travellers.Count == 0 ? null : rng.Pick(travellers);
    }

    private static List<Figure> Travellers(List<Figure> figures, int year)
    {
        var travellers = new List<Figure>();
        foreach (Figure figure in figures)
        {
            if (HasJourney(figure, year)) travellers.Add(figure);
        }

        return travellers;
    }

    private static bool HasJourney(Figure figure, int year)
    {
        foreach (Journey journey in figure.Journeys)
        {
            if (journey.Year <= year) return true;
        }

        return false;
    }

    private static List<Journey> JourneysBy(Figure figure, int year)
    {
        var trips = new List<Journey>();
        foreach (Journey journey in figure.Journeys)
        {
            if (journey.Year <= year) trips.Add(journey);
        }

        return trips;
    }

    private static CampaignRecord? PickCampaign(
        WorldState world, IRng rng, EntityId subject, EntityId context, List<CampaignRecord> campaigns)
    {
        CampaignRecord? requested = SubjectCampaign(world, subject, context, campaigns);
        if (!subject.IsNone || !context.IsNone) return requested;
        return campaigns.Count == 0 ? null : rng.Pick(campaigns);
    }

    private static Artifact? PickTreasure(
        WorldState world, IRng rng, EntityId subject, List<Artifact> artifacts)
    {
        if (!subject.IsNone && world.Artifacts.Contains(subject)) return world.Artifacts[subject];
        return artifacts.Count == 0 ? null : rng.Fork("artifact-subject").Pick(artifacts);
    }

    private static HolySite? PickDedication(
        WorldState world, IRng rng, EntityId subject, List<HolySite> dedications)
    {
        if (!subject.IsNone && world.HolySites.Contains(subject)) return world.HolySites[subject];
        return dedications.Count == 0 ? null : rng.Pick(dedications);
    }

    private static CampaignRecord? SubjectCampaign(
        WorldState world, EntityId subject, EntityId context, List<CampaignRecord> campaigns)
    {
        foreach (CampaignRecord campaign in campaigns)
        {
            if ((subject.IsNone || campaign.Figure.Id == subject)
                && (context.IsNone || campaign.War.Id == context))
            {
                return campaign;
            }
        }

        if (!subject.IsNone && world.Figures.Contains(subject) && !context.IsNone && world.Wars.Contains(context))
        {
            var record = new CampaignRecord(world.Figures[subject], world.Wars[context]);
            foreach (EntityId battleId in world.Wars[context].BattleIds)
            {
                if (!world.Battles.Contains(battleId)) continue;
                Battle battle = world.Battles[battleId];
                if (battle.AttackerCommanderId == subject || battle.DefenderCommanderId == subject)
                {
                    record.Battles.Add(battle);
                }
            }

            return record.Battles.Count == 0 ? null : record;
        }

        return campaigns.Count == 0 ? null : campaigns[0];
    }

    private static List<HolySite> DedicationSubjects(
        WorldState world, Settlement settlement, int year)
    {
        var sites = new List<HolySite>();
        foreach (HolySite site in world.HolySites)
        {
            if (site.FoundedYear > year) continue;
            if (site.ReligionId != settlement.ReligionId && site.SettlementId != settlement.Id)
            {
                continue;
            }

            sites.Add(site);
        }

        return sites;
    }

    // -----------------------------------------------------------------------
    // Subjects
    // -----------------------------------------------------------------------

    private static List<Figure> NotableFigures(
        WorldState world, Civilization civilization, int year)
    {
        var figures = new List<Figure>();

        foreach (EntityId id in civilization.RulerIds)
        {
            if (!world.Figures.Contains(id)) continue;

            Figure figure = world.Figures[id];
            if (figure.BirthYear <= year && !figures.Contains(figure)) figures.Add(figure);
        }

        // A realm can briefly have no usable ruler record after its house fails. A titled local
        // figure is still somebody its scribes could write a life of.
        if (figures.Count == 0)
        {
            foreach (Figure figure in world.Figures)
            {
                if (figure.CivilizationId == civilization.Id
                    && figure.BirthYear <= year
                    && figure.Offices.Count > 0)
                {
                    figures.Add(figure);
                }
            }
        }

        return figures;
    }

    private static List<CampaignRecord> Campaigns(
        WorldState world, Civilization civilization, int year)
    {
        var records = new List<CampaignRecord>();

        foreach (War war in world.Wars)
        {
            if (war.StartYear > year || !war.Involves(civilization.Id)) continue;

            foreach (EntityId battleId in war.BattleIds)
            {
                if (!world.Battles.Contains(battleId)) continue;

                Battle battle = world.Battles[battleId];
                if (battle.Year > year) continue;

                if (battle.AttackerId == civilization.Id)
                {
                    AddCampaign(records, world, war, battle, battle.AttackerCommanderId);
                }

                if (battle.DefenderId == civilization.Id)
                {
                    AddCampaign(records, world, war, battle, battle.DefenderCommanderId);
                }
            }
        }

        return records;
    }

    private static void AddCampaign(
        List<CampaignRecord> records,
        WorldState world,
        War war,
        Battle battle,
        EntityId commanderId)
    {
        if (commanderId.IsNone || !world.Figures.Contains(commanderId)) return;

        CampaignRecord? record = null;
        foreach (CampaignRecord candidate in records)
        {
            if (candidate.Figure.Id == commanderId && candidate.War.Id == war.Id)
            {
                record = candidate;
                break;
            }
        }

        if (record is null)
        {
            record = new CampaignRecord(world.Figures[commanderId], war);
            records.Add(record);
        }

        record.Battles.Add(battle);
    }

    private static Religion? ReligionAt(WorldState world, Settlement settlement, int year)
    {
        if (settlement.ReligionId.IsNone || !world.Religions.Contains(settlement.ReligionId))
        {
            return null;
        }

        Religion religion = world.Religions[settlement.ReligionId];
        return religion.FoundedYear <= year ? religion : null;
    }

    /// <summary>Treasures this settlement's scribes could plausibly know enough to describe.</summary>
    private static List<Artifact> ArtifactSubjects(
        WorldState world, Settlement settlement, Civilization civilization, int year)
    {
        var artifacts = new List<Artifact>();

        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.CreatedYear > year) continue;

            EntityId holderId = HoldingAt(artifact, year);
            bool heldLocally = holderId == settlement.Id;
            bool heldInRealm = !holderId.IsNone
                && world.Settlements.Contains(holderId)
                && world.Settlements[holderId].CivilizationId == civilization.Id;

            bool madeInRealm = world.Settlements.Contains(artifact.OriginSettlementId)
                && (world.Settlements[artifact.OriginSettlementId].FoundedBy == civilization.Id
                    || world.Settlements[artifact.OriginSettlementId].CivilizationId == civilization.Id);

            bool sharedFaith = !settlement.ReligionId.IsNone
                && artifact.ReligionId == settlement.ReligionId;

            if (heldLocally || heldInRealm || madeInRealm || sharedFaith) artifacts.Add(artifact);
        }

        return artifacts;
    }

    // -----------------------------------------------------------------------
    // Lives and campaigns
    // -----------------------------------------------------------------------

    private static TomeContents Biography(
        WorldState world, Figure figure, int year, IRng rng, double learning)
    {
        var sections = new List<TomeSection>();
        var origins = new List<EntityId> { figure.Id };

        string born = figure.FullName + " was born in "
                      + figure.BirthYear.ToString(CultureInfo.InvariantCulture);
        if (!figure.BirthSettlementId.IsNone && world.Settlements.Contains(figure.BirthSettlementId))
        {
            born += " at " + world.NameOf(figure.BirthSettlementId);
            origins.Add(figure.BirthSettlementId);
        }

        born += ".";

        if (!figure.DynastyId.IsNone && world.Dynasties.Contains(figure.DynastyId))
        {
            born += " " + Subject(figure) + " was born to the "
                    + world.NameOf(figure.DynastyId) + " house.";
            origins.Add(figure.DynastyId);
        }

        List<EntityId> parents = Existing(world, figure.Parents(), f => f.BirthYear <= year);
        if (parents.Count > 0)
        {
            born += " The record names " + Names(world, parents) + " as "
                    + (parents.Count == 1 ? "a parent." : "the parents.");
            origins.AddRange(parents);
        }

        if (figure.DeathYear is int death && death <= year)
        {
            string when = death.ToString(CultureInfo.InvariantCulture);
            born += figure.DeathCause == DeathCause.Execution
                ? " " + Subject(figure) + " was put to death in " + when
                  + (figure.DeathDetail is { } reason ? ", " + reason : string.Empty) + "."
                : " " + Subject(figure) + " died in " + when + ", of "
                  + (figure.DeathDetail ?? Houses.CauseLabel(figure.DeathCause)) + ".";
        }

        sections.Add(Section("Origins", born, origins));

        List<OfficeHolding> titles = new();
        foreach (OfficeHolding title in figure.Offices)
        {
            if (title.FromYear <= year) titles.Add(title);
        }

        if (titles.Count > 0)
        {
            var offices = new List<string>(titles.Count);
            var officeRefs = new List<EntityId> { figure.Id };

            foreach (OfficeHolding title in titles)
            {
                int? ended = title.ToYear is int to && to <= year ? to : null;
                string span = ended is int end
                    ? title.FromYear.ToString(CultureInfo.InvariantCulture) + "–"
                      + end.ToString(CultureInfo.InvariantCulture)
                    : "from " + title.FromYear.ToString(CultureInfo.InvariantCulture)
                      + " through the writing of this account";

                offices.Add(
                    title.Title + " of " + world.NameOf(title.CivilizationId) + " (" + span + ")");
                officeRefs.Add(title.CivilizationId);
            }

            sections.Add(Section(
                "Offices",
                Subject(figure) + " held " + Join(offices) + ".",
                officeRefs));
        }

        List<EntityId> spouses = Existing(
            world, figure.SpouseIds, spouse => spouse.BirthYear <= year);
        List<EntityId> children = Existing(
            world, figure.ChildIds, child => child.BirthYear <= year);

        if (spouses.Count > 0 || children.Count > 0)
        {
            string household = spouses.Count == 0
                ? "No spouse is named in the surviving record."
                : Subject(figure) + " married " + Names(world, spouses) + ".";

            household += children.Count == 0
                ? " No children are recorded by this date."
                : " The children recorded by this date were " + Names(world, children) + ".";

            sections.Add(Section(
                "Household",
                household,
                References(new[] { figure.Id }.Concat(spouses).Concat(children))));
        }

        List<CampaignRecord> service = CampaignsForFigure(world, figure, year);
        if (service.Count > 0)
        {
            int engagements = 0;
            var wars = new List<EntityId>();
            foreach (CampaignRecord campaign in service)
            {
                engagements += campaign.Battles.Count;
                wars.Add(campaign.War.Id);
            }

            string deeds = Subject(figure) + " commanded "
                           + Count(engagements, "recorded engagement", "recorded engagements")
                           + " in " + Names(world, wars) + ".";

            sections.Add(Section("Wars", deeds, References(new[] { figure.Id }.Concat(wars))));
        }

        List<Journey> trips = JourneysBy(figure, year);
        if (trips.Count > 0)
        {
            var places = new List<EntityId> { figure.Id };
            var legs = new List<string>(trips.Count);
            foreach (Journey trip in trips)
            {
                legs.Add(world.NameOf(trip.ToSettlementId) + " in "
                         + trip.Year.ToString(CultureInfo.InvariantCulture));
                places.Add(trip.ToSettlementId);
            }

            sections.Add(Section(
                "Travels",
                Subject(figure) + " was recorded on the road to " + Join(legs) + ".",
                places));
        }

        if (figure.DeathYear is int died
            && year - died >= 40
            && Misremembers(rng, learning, year - died))
        {
            sections.Add(Section(
                "Later memory",
                "Scribes writing long after "
                    + figure.FullName
                    + "'s death disagree about the lesser offices "
                    + Subject(figure).ToLowerInvariant()
                    + " held, and some place events a handful of years from where the older record puts them.",
                figure.Id));
        }

        return new TomeContents(
            TomeContentKind.Biography,
            figure.Id,
            EntityId.None,
            sections,
            year);
    }

    private static TomeContents Itinerary(WorldState world, Figure figure, int year)
    {
        List<Journey> trips = JourneysBy(figure, year);
        var refs = new List<EntityId> { figure.Id };
        var lines = new List<string>();

        foreach (Journey trip in trips)
        {
            string purpose = trip.Kind switch
            {
                JourneyKind.Trade => "on trade",
                JourneyKind.Pilgrimage => "on pilgrimage",
                JourneyKind.Mission => "on a clerical errand",
                JourneyKind.Voyage => "at sea",
                _ => "as a guest",
            };

            lines.Add(
                "In " + trip.Year.ToString(CultureInfo.InvariantCulture) + " "
                + Subject(figure).ToLowerInvariant() + " went from "
                + world.NameOf(trip.FromSettlementId) + " to "
                + world.NameOf(trip.ToSettlementId) + ", " + purpose + ".");
            refs.Add(trip.FromSettlementId);
            refs.Add(trip.ToSettlementId);
            if (!trip.ViaId.IsNone) refs.Add(trip.ViaId);
        }

        if (lines.Count == 0)
        {
            lines.Add(Subject(figure) + " kept a book of travels, though no journey had yet been entered.");
        }

        return new TomeContents(
            TomeContentKind.Itinerary,
            figure.Id,
            EntityId.None,
            new[]
            {
                Section(
                    "Itinerary",
                    "This is a book of the roads " + figure.FullName + " took. "
                    + string.Join(" ", lines),
                    refs),
            },
            year);
    }

    private static TomeContents Campaign(
        WorldState world, CampaignRecord record, int year, IRng rng, double learning)
    {
        Figure figure = record.Figure;
        War war = record.War;
        List<Battle> battles = record.Battles;
        Battle first = battles[0];

        EntityId firstRealm = SideLedBy(first, figure.Id);
        string opening = "The " + war.Name + " began in "
                         + war.StartYear.ToString(CultureInfo.InvariantCulture) + ", "
                         + Warfare.CauseLabel(war.Cause) + ". " + figure.FullName
                         + " first took the field for " + world.NameOf(firstRealm) + " at the "
                         + first.Name + " in " + first.Year.ToString(CultureInfo.InvariantCulture) + ".";

        var sections = new List<TomeSection>
        {
            Section("The war", opening, figure.Id, firstRealm, war.Id, first.Id),
        };

        int wins = 0;
        int ownLosses = 0;
        int firstYear = int.MaxValue;
        int lastYear = int.MinValue;

        foreach (Battle battle in battles)
        {
            EntityId side = SideLedBy(battle, figure.Id);
            if (battle.VictorId == side) wins++;

            ownLosses += battle.AttackerCommanderId == figure.Id
                ? battle.AttackerLosses
                : battle.DefenderLosses;

            firstYear = Math.Min(firstYear, battle.Year);
            lastYear = Math.Max(lastYear, battle.Year);
        }

        int losses = battles.Count - wins;
        string service = Subject(figure) + " commanded "
                         + Count(battles.Count, "engagement", "engagements") + " between "
                         + firstYear.ToString(CultureInfo.InvariantCulture) + " and "
                         + lastYear.ToString(CultureInfo.InvariantCulture) + ": "
                         + Count(wins, "victory", "victories") + " and "
                         + Count(losses, "defeat", "defeats") + ". "
                         + Count(ownLosses, "soldier", "soldiers")
                         + " under " + Possessive(figure).ToLowerInvariant() + " command were lost.";

        sections.Add(Section(
            "Service",
            service,
            References(new[] { figure.Id, war.Id }.Concat(battles.Select(b => b.Id)))));

        var entries = new List<string>();
        var entryRefs = new List<EntityId> { figure.Id, war.Id };
        int shown = Math.Min(3, battles.Count);

        for (int i = 0; i < shown; i++)
        {
            Battle battle = battles[i];
            bool ledAttackers = battle.AttackerCommanderId == figure.Id;
            EntityId side = ledAttackers ? battle.AttackerId : battle.DefenderId;
            int strength = ledAttackers ? battle.AttackerStrength : battle.DefenderStrength;
            int dead = ledAttackers ? battle.AttackerLosses : battle.DefenderLosses;
            string result = battle.VictorId == side ? "prevailed" : "was defeated";

            int toldYear = battle.Year;
            int toldStrength = strength;
            int toldDead = dead;
            if (Misremembers(rng, learning, year - battle.Year))
            {
                toldYear += rng.NextInt(-MemoryDriftYears, MemoryDriftYears + 1);
                if (toldYear < war.StartYear) toldYear = war.StartYear;
                if (toldYear > year) toldYear = year;
                toldStrength = Math.Max(1, (int)(strength * rng.NextDouble(0.7, 1.45)));
                toldDead = Math.Max(0, (int)(dead * rng.NextDouble(0.6, 1.55)));
            }

            entries.Add(
                "At the " + battle.Name + " in "
                + toldYear.ToString(CultureInfo.InvariantCulture) + ", "
                + Subject(figure).ToLowerInvariant() + " led "
                + toldStrength.ToString("N0", CultureInfo.InvariantCulture) + " and " + result
                + "; " + toldDead.ToString("N0", CultureInfo.InvariantCulture)
                + " of the force were lost"
                + (battle.Sacked ? ", and the settlement was sacked" : string.Empty));

            entryRefs.Add(battle.Id);
            entryRefs.Add(battle.RegionId);
            if (!battle.SettlementId.IsNone) entryRefs.Add(battle.SettlementId);
        }

        sections.Add(Section("Recorded engagements", string.Join(". ", entries) + ".", entryRefs));

        string aftermath;
        var aftermathRefs = new List<EntityId> { war.Id };

        if (war.EndYear is int end && end <= year)
        {
            int dead = war.AttackerLosses + war.DefenderLosses;
            aftermath = "The war ended in " + end.ToString(CultureInfo.InvariantCulture) + ", "
                        + Warfare.OutcomeLabel(war.Outcome) + ". It cost "
                        + Count(dead, "recorded life", "recorded lives") + " and transferred "
                        + Count(war.CededRegionIds.Count, "region", "regions") + ".";
            aftermathRefs.AddRange(war.CededRegionIds);
        }
        else
        {
            aftermath = "The outcome was still unsettled when this account was written in "
                        + year.ToString(CultureInfo.InvariantCulture) + ".";
        }

        sections.Add(Section("Aftermath", aftermath, aftermathRefs));

        return new TomeContents(TomeContentKind.Campaign, figure.Id, war.Id, sections, year);
    }

    private static List<CampaignRecord> CampaignsForFigure(
        WorldState world, Figure figure, int year)
    {
        var records = new List<CampaignRecord>();

        foreach (War war in world.Wars)
        {
            if (war.StartYear > year) continue;

            CampaignRecord? record = null;
            foreach (EntityId battleId in war.BattleIds)
            {
                if (!world.Battles.Contains(battleId)) continue;

                Battle battle = world.Battles[battleId];
                if (battle.Year > year
                    || (battle.AttackerCommanderId != figure.Id
                        && battle.DefenderCommanderId != figure.Id))
                {
                    continue;
                }

                record ??= new CampaignRecord(figure, war);
                record.Battles.Add(battle);
            }

            if (record is not null) records.Add(record);
        }

        return records;
    }

    // -----------------------------------------------------------------------
    // Treasures
    // -----------------------------------------------------------------------

    /// <summary>Describes why an artifact was made and what was known of it at writing time.</summary>
    private static TomeContents ArtifactHistory(WorldState world, Artifact artifact, int year)
    {
        var references = new List<EntityId> { artifact.Id, artifact.OriginSettlementId };
        string making = artifact.Name + " was made in "
                        + artifact.CreatedYear.ToString(CultureInfo.InvariantCulture)
                        + " at " + world.NameOf(artifact.OriginSettlementId) + ". "
                        + ArtifactPurpose(world, artifact, references);

        var known = new List<ArtifactHolding>();
        foreach (ArtifactHolding holding in artifact.Provenance)
        {
            if (holding.Year > year) break;
            known.Add(holding);
        }

        var journey = new List<string>();
        EntityId lastPlace = EntityId.None;
        int moves = 0;

        foreach (ArtifactHolding holding in known)
        {
            if (!holding.SettlementId.IsNone)
            {
                if (lastPlace.IsNone)
                {
                    journey.Add(
                        "The first record places it at " + world.NameOf(holding.SettlementId)
                        + " in " + holding.Year.ToString(CultureInfo.InvariantCulture) + ".");
                }
                else
                {
                    moves++;
                    journey.Add(
                        "In " + holding.Year.ToString(CultureInfo.InvariantCulture)
                        + " it came to " + world.NameOf(holding.SettlementId)
                        + ", " + holding.How + ".");
                }

                lastPlace = holding.SettlementId;
                references.Add(holding.SettlementId);
            }
            else if (!lastPlace.IsNone)
            {
                journey.Add(
                    "In " + holding.Year.ToString(CultureInfo.InvariantCulture)
                    + " it was lost at " + world.NameOf(lastPlace)
                    + ", " + holding.How + ".");
            }
        }

        ArtifactHolding last = known[^1];
        string lastRecord;
        if (last.SettlementId.IsNone)
        {
            lastRecord = artifact.Name + " had been lost by the writing of this account. "
                         + "Its last recorded location was " + world.NameOf(lastPlace)
                         + "; it was lost there in "
                         + last.Year.ToString(CultureInfo.InvariantCulture)
                         + ", " + last.How + ".";
        }
        else
        {
            lastRecord = "When this account was written in "
                         + year.ToString(CultureInfo.InvariantCulture) + ", "
                         + artifact.Name + " was last recorded at "
                         + world.NameOf(last.SettlementId) + ". The record preserved "
                         + Count(moves, "change of hands", "changes of hands") + ".";
        }

        return new TomeContents(
            TomeContentKind.ArtifactHistory,
            artifact.Id,
            EntityId.None,
            new[]
            {
                Section("Making", making, references),
                Section("Recorded journey", string.Join(" ", journey), references),
                Section("Last record", lastRecord, references),
            },
            year);
    }

    private static string ArtifactPurpose(
        WorldState world, Artifact artifact, List<EntityId> references)
    {
        if (!artifact.CreatorId.IsNone && world.Figures.Contains(artifact.CreatorId))
        {
            references.Add(artifact.CreatorId);
        }

        if (!artifact.ReligionId.IsNone && world.Religions.Contains(artifact.ReligionId))
        {
            references.Add(artifact.ReligionId);
        }

        return artifact.Kind switch
        {
            ArtifactKind.Regalia when !artifact.PatronId.IsNone
                => "It was made for " + world.NameOf(artifact.PatronId)
                   + " as a visible sign of the right to rule.",
            ArtifactKind.Regalia
                => "It was made as a visible sign of its ruler's authority.",
            ArtifactKind.Weapon
                => "It was fashioned as a weapon for war and defence.",
            ArtifactKind.Armor
                => "It was made as harness for a lord who expected to fight in it.",
            ArtifactKind.Relic when !artifact.ReligionId.IsNone
                => "It was made for veneration by followers of the "
                   + world.NameOf(artifact.ReligionId) + ".",
            ArtifactKind.Relic
                => "It was preserved as a sacred object for veneration.",
            ArtifactKind.Idol when !artifact.ReligionId.IsNone
                => "It was made as an image of worship for followers of the "
                   + world.NameOf(artifact.ReligionId) + ".",
            ArtifactKind.Idol
                => "It was made as an image for worship.",
            ArtifactKind.Jewel
                => "It was made to display wealth and the skill of its makers.",
            ArtifactKind.Tome when artifact.TomeContents is TomeContents contents
                => WrittenPurpose(world, contents, references),
            ArtifactKind.Tome
                => "It was written to preserve an account for later readers.",
            _ => "Its recorded form explains the purpose for which it was made.",
        };
    }

    private static string WrittenPurpose(
        WorldState world, TomeContents contents, List<EntityId> references)
    {
        references.Add(contents.SubjectId);
        if (!contents.ContextId.IsNone) references.Add(contents.ContextId);

        string form = contents.Kind switch
        {
            TomeContentKind.Biography => "a life",
            TomeContentKind.Campaign => "a campaign account",
            TomeContentKind.ReligiousRite => "a body of rites",
            TomeContentKind.ReligiousTeaching => "religious teaching",
            TomeContentKind.ArtifactHistory => "the history of another artifact",
            TomeContentKind.Cosmology => "an account of the heavens",
            TomeContentKind.Dedication => "a dedication",
            TomeContentKind.RealmChronicle => "a chronicle of the realm",
            TomeContentKind.Itinerary => "an itinerary",
            _ => "local annals",
        };

        return "It was written to preserve " + form + " concerning "
               + world.NameOf(contents.SubjectId) + ".";
    }

    /// <summary>The artifact's holder at a given year, or none once its loss was recorded.</summary>
    private static EntityId HoldingAt(Artifact artifact, int year)
    {
        EntityId holder = EntityId.None;

        foreach (ArtifactHolding holding in artifact.Provenance)
        {
            if (holding.Year > year) break;
            holder = holding.SettlementId;
        }

        return holder;
    }

    // -----------------------------------------------------------------------
    // Faith, cosmos and dedications
    // -----------------------------------------------------------------------

    private static TomeContents ReligiousRite(WorldState world, Religion religion, int year)
    {
        IRng lore = world.Root.Fork("religion.rite", religion.Id.ToDiscriminator());
        FaithCharacter faith = religion.Character;
        string name = lore.Pick(RiteNames(faith));
        string observance = "The " + name + " is observed " + lore.Pick(RiteTimes(faith))
                            + ". Worshippers " + lore.Pick(RiteActions(faith)) + ".";
        string offering = "An offering of " + lore.Pick(RiteOfferings(faith)) + " is made "
                          + lore.Pick(RitePurposes(faith)) + ".";

        return new TomeContents(
            TomeContentKind.ReligiousRite,
            religion.Id,
            EntityId.None,
            new[]
            {
                ReligionOrigins(world, religion, year),
                Section(name, observance, religion.Id),
                Section("Offering and purpose", offering, religion.Id),
            },
            year);
    }

    private static string[] RiteNames(FaithCharacter faith) => faith.Festival switch
    {
        FestivalSeason.Spring => new[] { "Vigil of First Green", "Rite of the Open Hand", "Washing at First Light" },
        FestivalSeason.Summer => new[] { "Feast of High Sun", "Procession of Ash", "Keeping of Names" },
        FestivalSeason.Autumn => new[] { "Feast of Returning", "Vigil of Lamps", "Rite of the Stored Harvest" },
        _ => new[] { "Vigil of the Long Night", "Keeping of Names", "Procession of Ash" },
    };

    private static string[] RiteTimes(FaithCharacter faith) => faith.Prayer switch
    {
        PrayerCadence.Daily => new[]
        {
            "at first light each day",
            "after sunset each day",
            "before a household begins its work",
        },
        PrayerCadence.Weekly => new[]
        {
            "after sunset on the gathering day",
            "at first light on the gathering day",
            "before a household begins a journey",
        },
        _ => new[]
        {
            "at the turning of each season",
            "on the anniversary of the faith's first preaching",
            "in " + FaithCharacters.Label(faith.Festival) + ", at the great gathering",
        },
    };

    private static string[] RiteActions(FaithCharacter faith) => faith.Deity switch
    {
        DeityStructure.Animistic => new[]
        {
            "leave a portion of food at the edge of the wood",
            "walk three times around the gathering place in silence",
            "wash their hands in running water and speak the names of the local spirits",
        },
        DeityStructure.Pantheistic => new[]
        {
            "stand facing the open sky until the assembly is still",
            "light one lamp from another until the gathering is illuminated",
            "touch the ground and the threshold of the sanctuary in turn",
        },
        DeityStructure.Monotheistic => new[]
        {
            "kneel while the names of the dead are spoken",
            "share bread before reciting the promises of the community",
            "wash their hands and touch the threshold of the sanctuary",
        },
        _ => new[]
        {
            "stand in a circle while the names of their dead are spoken",
            "light one lamp from another until the assembly is illuminated",
            "share bread before reciting the promises of the community",
        },
    };

    private static string[] RiteOfferings(FaithCharacter faith) => faith.Diet switch
    {
        DietaryRule.TabooFlesh => new[]
        {
            "bread and salt",
            "oil for the sanctuary lamps",
            "flowers gathered outside the settlement walls",
        },
        DietaryRule.TabooIntoxicants => new[]
        {
            "bread and salt",
            "water drawn at first light",
            "a ribbon bearing the name of an ancestor",
        },
        DietaryRule.Fasting => new[]
        {
            "a cup of water after the fast is lifted",
            "oil for the sanctuary lamps",
            "the first grain of the season, uneaten",
        },
        _ => new[]
        {
            "bread and salt",
            "oil for the sanctuary lamps",
            "the first cup of the season's drink",
            "a ribbon bearing the name of an ancestor",
        },
    };

    private static string[] RitePurposes(FaithCharacter faith) => faith.Afterlife switch
    {
        Afterlife.Ancestral => new[]
        {
            "to remember obligations between the living and the dead",
            "to feed those who still sit among their people",
            "to renew the promises made at the faith's founding",
        },
        Afterlife.Judgement => new[]
        {
            "to ask to be weighed honestly",
            "to renew the promises made at the faith's founding",
            "to reconcile neighbours before witnesses",
        },
        Afterlife.Rebirth => new[]
        {
            "to mark gratitude for what the community has preserved",
            "to ask a kinder birth for those who have gone",
            "to renew the promises made at the faith's founding",
        },
        Afterlife.Union => new[]
        {
            "to remember that the self is not the last word",
            "to mark gratitude for what the community has preserved",
            "to ask safe passage through uncertainty",
        },
        _ => new[]
        {
            "to remember the names that would otherwise be lost",
            "to ask safe passage through uncertainty",
            "to reconcile neighbours before witnesses",
        },
    };

    private static TomeContents ReligiousTeaching(
        WorldState world, Religion religion, int year)
    {
        IRng lore = world.Root.Fork("religion.teaching", religion.Id.ToDiscriminator());
        FaithCharacter faith = religion.Character;
        string authority = religion.Fervour >= 0.65
            ? "The text commands: "
            : "The text teaches: ";

        return new TomeContents(
            TomeContentKind.ReligiousTeaching,
            religion.Id,
            EntityId.None,
            new[]
            {
                ReligionOrigins(world, religion, year),
                Section("First principle", authority + lore.Pick(Teachings(faith)), religion.Id),
                Section("Instruction", lore.Pick(Instructions(faith)), religion.Id),
            },
            year);
    }

    private static string[] Teachings(FaithCharacter faith) => faith.Dogma switch
    {
        DogmaEmphasis.Honour => new[]
        {
            "A slight unanswered is a slight invited.",
            "A promise witnessed by the community is sacred.",
            "Power is held in trust and is judged by what it preserves.",
        },
        DogmaEmphasis.Mercy => new[]
        {
            "Wisdom is proved by restraint when vengeance is possible.",
            "The stranger and the neighbour are owed the same honest measure.",
            "Loss must be named before renewal can begin.",
        },
        DogmaEmphasis.Purity => new[]
        {
            "What is kept clean is kept holy.",
            "A promise witnessed by the community is sacred.",
            "Memory binds the living to those who came before.",
        },
        DogmaEmphasis.Knowledge => new[]
        {
            "What is not written will be rewritten by whoever speaks next.",
            "Power is held in trust and is judged by what it preserves.",
            "Loss must be named before renewal can begin.",
        },
        DogmaEmphasis.Dominion => new[]
        {
            "The faithful are owed the ground they can hold.",
            "A slight unanswered is a slight invited.",
            "Power is held in trust and is judged by what it preserves.",
        },
        _ => new[]
        {
            "The stranger and the neighbour are owed the same honest measure.",
            "Travellers are to be received before they are judged.",
            "A promise witnessed by the community is sacred.",
        },
    };

    private static string[] Instructions(FaithCharacter faith)
    {
        var lines = new List<string>
        {
            faith.Dogma switch
            {
                DogmaEmphasis.Hospitality =>
                    "Travellers are to be offered water before they are asked their business.",
                DogmaEmphasis.Knowledge =>
                    "Each household is to keep the names of its dead and recite them once each year.",
                DogmaEmphasis.Honour =>
                    "A leader must hear a grievance in public before passing judgment.",
                DogmaEmphasis.Dominion =>
                    "A leader must hear a grievance in public before passing judgment.",
                DogmaEmphasis.Purity =>
                    "Followers are instructed to settle disputes before sharing a ceremonial meal.",
                _ => "Debts of food are forgiven after a failed harvest, but debts of violence require witness.",
            },
            "One day in each " + FaithCharacters.Label(faith.Festival)
            + " is reserved for the great gathering of the faithful.",
        };

        if (faith.Diet != DietaryRule.None)
        {
            lines.Add(faith.Diet switch
            {
                DietaryRule.Fasting => "A fast is kept before the gathering, and broken together.",
                DietaryRule.TabooFlesh => "Flesh is not eaten on days of observance.",
                _ => "No intoxicant is taken inside a house of worship.",
            });
        }

        if (faith.Dress != DressCode.None)
        {
            lines.Add(faith.Dress switch
            {
                DressCode.Modest => "The faithful cover the body when they enter a sacred place.",
                DressCode.ClericalColour => "Those who serve at the altar wear the colour of the faith.",
                _ => "The faithful mark themselves so that a stranger can name the church they keep.",
            });
        }

        if (faith.CelibateClergy)
        {
            lines.Add("Those who take holy office do not marry.");
        }

        return lines.ToArray();
    }

    private static TomeSection ReligionOrigins(WorldState world, Religion religion, int year)
    {
        var references = new List<EntityId> { religion.Id, religion.OriginSettlementId };
        string text = "The " + religion.Name + " was first preached in "
                      + religion.FoundedYear.ToString(CultureInfo.InvariantCulture) + " at "
                      + world.NameOf(religion.OriginSettlementId);

        if (!religion.FounderId.IsNone && world.Figures.Contains(religion.FounderId))
        {
            text += " by " + world.NameOf(religion.FounderId);
            references.Add(religion.FounderId);
        }

        text += ". It is a " + FaithCharacters.Label(religion.Character.Deity)
                + " faith, teaching " + FaithCharacters.Label(religion.Character.Soul)
                + " and " + FaithCharacters.Label(religion.Character.Afterlife) + ".";

        if (!religion.ParentId.IsNone && world.Religions.Contains(religion.ParentId))
        {
            text += " It broke from the " + world.NameOf(religion.ParentId) + ".";
            references.Add(religion.ParentId);
        }

        if (religion.EndedYear is int ended && ended <= year)
        {
            text += " Its last congregation was gone by "
                    + ended.ToString(CultureInfo.InvariantCulture) + ".";
        }

        return Section("Origins", text, references);
    }

    /// <summary>
    /// What the sky's near bodies look like from the ground, as a faith writes them down: the
    /// moons that cross this world's nights, and the ringed giant a good eye can resolve.
    /// </summary>
    /// <remarks>
    /// A ring is the one thing in the rolled system that a pre-telescopic people cannot quite
    /// account for, so a learned faith records it as an oddity and a careless one records it
    /// wrongly — which is the same bargain the rest of a tome makes with what it knows.
    /// </remarks>
    private static string Wanderers(
        WorldCosmology sky, IRng rng, double learning, int year, Religion religion)
    {
        CompanionPlanet? ringed = null;
        foreach (CompanionPlanet body in sky.Companions)
        {
            if (body.Ring is not null)
            {
                ringed = body;
                break;
            }
        }

        IReadOnlyList<SystemMoon> nightly = sky.Kind == WorldKind.Moon ? sky.Moons : sky.HomeMoons;
        int companions = sky.Kind == WorldKind.Moon
            ? Math.Max(0, nightly.Count - 1)
            : nightly.Count;

        string moons = companions switch
        {
            0 => "The scribes record no lesser light at all: the nights here are stars and nothing nearer.",
            1 => "One lesser light crosses the nights, and the rite counts its months.",
            _ => "The scribes count " + companions.ToString(CultureInfo.InvariantCulture)
                 + " lesser lights crossing the nights, each on its own month.",
        };

        if (ringed is null)
        {
            return moons;
        }

        // The body a moon world orbits does not wander: it stands where it stands, because the
        // world turns once for every time round it. A faith writes down what it sees.
        bool overhead = ringed.Role == CompanionRole.HostGiant;

        if (Misremembers(rng, learning, Math.Max(8, year - religion.FoundedYear)))
        {
            return overhead
                ? moons + " Of the great body overhead the copies disagree: some draw a girdle "
                  + "about it, and later hands take the girdle for an error of the pen and strike "
                  + "it out."
                : moons + " Of the great wanderer the copies disagree: some draw a girdle about it, "
                  + "and later hands take the girdle for an error of the pen and strike it out.";
        }

        return overhead
            ? moons + " The great body that stands unmoving overhead is drawn girdled — a band of "
              + ringed.Ring!.CompositionLabel
              + " standing off the body itself, which the scribes hold to be no part of it."
            : moons + " The greatest wanderer is drawn girdled — a band of "
              + ringed.Ring!.CompositionLabel
              + " standing off the body itself, which the scribes hold to be no part of it.";
    }

    private static TomeContents Cosmology(
        WorldState world, Religion religion, int year, IRng rng, double learning)
    {
        WorldFlavour flavour = world.Flavour;
        WorldCosmology sky = flavour.Cosmology;
        FaithCharacter faith = religion.Character;
        var references = new List<EntityId> { religion.Id };

        string seat = flavour.Kind == WorldKind.Moon
            ? flavour.Name + " is taught as a lesser body circling " + (flavour.ParentName ?? "a greater world")
            : flavour.Name + " is taught as a world set in its own course";

        string lights = "The greater light returns in "
                        + sky.OrbitalPeriodDays.ToString("0", CultureInfo.InvariantCulture)
                        + " days, and the faithful mark "
                        + FaithCharacters.Label(faith.Festival)
                        + " by that turning.";

        if (Misremembers(rng, learning, Math.Max(8, year - religion.FoundedYear)))
        {
            lights = "Later teachers disagree about the count of days in the greater turning, "
                     + "and some name a second light that the older rite never counted.";
        }

        string order = faith.Deity switch
        {
            DeityStructure.Monotheistic =>
                "The " + religion.Name + " holds that one will set the lights in their places.",
            DeityStructure.Pantheistic =>
                "The " + religion.Name + " holds that the world and the lights are of one substance.",
            DeityStructure.Animistic =>
                "The " + religion.Name + " holds that each light has its own spirit, as woods and rivers do.",
            _ =>
                "The " + religion.Name + " holds that several powers share the keeping of the sky.",
        };

        string wanderers = Wanderers(sky, rng, learning, year, religion);

        HostGalaxy galaxy = sky.Galaxy;
        string host = galaxy.Blueprint.IsElliptical
            ? "The scribes place the world in a round gathering of lights, far from the crowded heart."
            : galaxy.Location.InSpiralArm
                ? "The scribes place the world in a winding arm of the " + galaxy.Blueprint.MorphologyLabel + " host, among the denser lights."
                : "The scribes place the world in a quiet reach between the winding arms of the " + galaxy.Blueprint.MorphologyLabel + " host.";

        return new TomeContents(
            TomeContentKind.Cosmology,
            religion.Id,
            EntityId.None,
            new[]
            {
                ReligionOrigins(world, religion, year),
                Section("The world", seat + ". " + world.Flavour.Designation + " is the name the scribes use.", references),
                Section("The host", host, religion.Id),
                Section("The lights", lights, religion.Id),
                Section("The wanderers", wanderers, religion.Id),
                Section("Teaching", order, religion.Id),
            },
            year);
    }

    private static TomeContents Dedication(WorldState world, HolySite site, int year)
    {
        HolySiteDescription described = site.Description;
        var references = new List<EntityId> { site.Id, site.ReligionId };

        string raised = site.Name + " was established in "
                        + site.FoundedYear.ToString(CultureInfo.InvariantCulture)
                        + " for the " + world.NameOf(site.ReligionId)
                        + ". It is a " + site.Kind.ToString().ToLowerInvariant()
                        + ", raised for " + described.Dedication + ".";

        if (!described.DedicateeId.IsNone && world.Figures.Contains(described.DedicateeId))
        {
            references.Add(described.DedicateeId);
            Figure dedicatee = world.Figures[described.DedicateeId];
            raised += " The living record names " + dedicatee.FullName + ".";
        }

        if (site.IsWithinSettlement)
        {
            references.Add(site.SettlementId);
            raised += " It stands at " + world.NameOf(site.SettlementId) + ".";
        }

        string observance = described.Atmosphere + " " + described.Offering;

        return new TomeContents(
            TomeContentKind.Dedication,
            site.Id,
            described.DedicateeId,
            new[]
            {
                Section("The place", raised, references),
                Section("Observance", observance, site.Id, site.ReligionId),
            },
            year);
    }

    private static TomeContents RealmChronicle(
        WorldState world, Civilization civilization, int year, IRng rng, double learning)
    {
        string founding = civilization.Name + " was founded in "
                          + civilization.FoundedYear.ToString(CultureInfo.InvariantCulture)
                          + ".";
        var refs = new List<EntityId> { civilization.Id };
        if (!civilization.CurrentRulerId.IsNone)
        {
            refs.Add(civilization.CurrentRulerId);
            founding += " At the writing of this chronicle its ruler was "
                        + world.NameOf(civilization.CurrentRulerId) + ".";
        }

        var entries = new List<HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year <= year && entry.References().Contains(civilization.Id)) entries.Add(entry);
        }

        int first = Math.Max(0, entries.Count - 5);
        var lines = new List<string>();
        var eventRefs = new List<EntityId> { civilization.Id };

        int i = first;
        while (i < entries.Count)
        {
            int at = entries[i].Year;
            var clauses = new List<string>();
            bool drifted = false;

            while (i < entries.Count && entries[i].Year == at)
            {
                HistoryEvent entry = entries[i];
                clauses.Add(world.Narrate(entry));
                eventRefs.AddRange(entry.References());
                if (Misremembers(rng, learning, year - entry.Year)) drifted = true;
                i++;
            }

            int shown = at;
            string note = string.Empty;
            if (drifted)
            {
                shown = at + rng.NextInt(-3, 4);
                if (shown < civilization.FoundedYear) shown = civilization.FoundedYear;
                if (shown > year) shown = year;
                note = " Later copies disagree about the year.";
            }

            lines.Add(
                shown.ToString(CultureInfo.InvariantCulture) + ": " + string.Join(" ", clauses) + note);
        }

        if (lines.Count == 0) lines.Add("No event beyond the realm's founding was recorded.");

        return new TomeContents(
            TomeContentKind.RealmChronicle,
            civilization.Id,
            EntityId.None,
            new[]
            {
                Section("The realm", founding, refs),
                Section("Selected entries", string.Join(" ", lines), eventRefs),
            },
            year);
    }

    // -----------------------------------------------------------------------
    // Local annals
    // -----------------------------------------------------------------------

    private static TomeContents Annals(
        WorldState world, Settlement settlement, Civilization civilization, int year)
    {
        string founding = settlement.Name + " was founded in "
                          + settlement.FoundedYear.ToString(CultureInfo.InvariantCulture) + " by "
                          + civilization.Name + " in " + world.NameOf(settlement.RegionId) + ".";

        string character = "At the writing of these annals it was a "
                           + settlement.Tier.ToString().ToLowerInvariant() + " of "
                           + settlement.Population.ToString("N0", CultureInfo.InvariantCulture)
                           + " people, known for "
                           + Specializations.Label(settlement.Specialization) + ".";

        var characterRefs = new List<EntityId> { settlement.Id, civilization.Id };
        if (!settlement.ReligionId.IsNone && world.Religions.Contains(settlement.ReligionId))
        {
            character += " Its people followed the " + world.NameOf(settlement.ReligionId) + ".";
            characterRefs.Add(settlement.ReligionId);
        }

        var entries = new List<HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year <= year && entry.References().Contains(settlement.Id)) entries.Add(entry);
        }

        int first = Math.Max(0, entries.Count - 4);
        var lines = new List<string>();
        var eventRefs = new List<EntityId> { settlement.Id };

        int i = first;
        while (i < entries.Count)
        {
            int at = entries[i].Year;
            var clauses = new List<string>();

            while (i < entries.Count && entries[i].Year == at)
            {
                HistoryEvent entry = entries[i];
                clauses.Add(world.Narrate(entry));
                eventRefs.AddRange(entry.References());
                i++;
            }

            lines.Add(at.ToString(CultureInfo.InvariantCulture) + ": " + string.Join(" ", clauses));
        }

        if (lines.Count == 0) lines.Add("No event beyond the settlement's founding was recorded.");

        return new TomeContents(
            TomeContentKind.Annals,
            settlement.Id,
            EntityId.None,
            new[]
            {
                Section("Foundation", founding, settlement.Id, civilization.Id, settlement.RegionId),
                Section("The place", character, characterRefs),
                Section("Selected entries", string.Join(" ", lines), eventRefs),
            },
            year);
    }

    // -----------------------------------------------------------------------
    // Prose and references
    // -----------------------------------------------------------------------

    private static EntityId SideLedBy(Battle battle, EntityId figureId) =>
        battle.AttackerCommanderId == figureId ? battle.AttackerId : battle.DefenderId;

    private static string Subject(Figure figure) => figure.Sex == Sex.Female ? "She" : "He";

    private static string Possessive(Figure figure) => figure.Sex == Sex.Female ? "Her" : "His";

    private static TomeSection Section(
        string heading, string text, params EntityId[] references) =>
        new(heading, text, References(references));

    private static TomeSection Section(
        string heading, string text, IEnumerable<EntityId> references) =>
        new(heading, text, References(references));

    private static EntityId[] References(IEnumerable<EntityId> ids)
    {
        var references = new List<EntityId>();
        foreach (EntityId id in ids)
        {
            if (!id.IsNone && !references.Contains(id)) references.Add(id);
        }

        return references.ToArray();
    }

    private static List<EntityId> Existing(
        WorldState world,
        IEnumerable<EntityId> ids,
        Func<Figure, bool> include)
    {
        var existing = new List<EntityId>();
        foreach (EntityId id in ids)
        {
            if (world.Figures.Contains(id) && include(world.Figures[id])) existing.Add(id);
        }

        return existing;
    }

    private static string Names(WorldState world, IReadOnlyList<EntityId> ids)
    {
        var names = new List<string>(ids.Count);
        foreach (EntityId id in ids) names.Add(world.NameOf(id));
        return Join(names);
    }

    private static string Join(IReadOnlyList<string> items)
    {
        if (items.Count == 0) return string.Empty;
        if (items.Count == 1) return items[0];
        if (items.Count == 2) return items[0] + " and " + items[1];

        return string.Join(", ", items.Take(items.Count - 1)) + ", and " + items[^1];
    }

    private static string Count(int value, string singular, string plural) =>
        value.ToString("N0", CultureInfo.InvariantCulture) + " " + (value == 1 ? singular : plural);
}
