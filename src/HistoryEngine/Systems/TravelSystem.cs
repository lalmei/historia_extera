using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// People leaving home for a year and coming back: trade, visits, pilgrimage, and clergy on the road.
/// </summary>
/// <remarks>
/// <para>Residence is where they live. A journey is a trip. Changing one would make a merchant
/// vanish from their town every year they used a route, and the disasters that reach a residence
/// would miss them for no reason the chronicle could defend.</para>
///
/// <para>One journey per recorded adult per year, after the trade routes of that year exist so a
/// merchant walks a corridor that is actually open. The chronicle marks the trip Routine: the
/// life page wants the itinerary; the world's spine does not.</para>
///
/// <para><b>The road costs something.</b> A journey can be robbed, and it can kill the person who
/// made it. Without that, travel is the one thing in this world with no downside: unrest raises
/// brigandage that bites trade but never bites a traveller, a war closes a border nobody was
/// crossing, and three centuries of pilgrimage pass without a single pilgrim failing to come
/// home. The hazard is deliberately small — the overwhelming majority of trips end at the
/// traveller's own hearth — but it is not zero, and where it lands it lands with a place and a
/// cause the chronicle can name.</para>
///
/// <para><b>This is where a road is finally read.</b> A route that has earned a cut way is safer
/// to travel than open country, and a paved one safer again — bridges instead of fords are most
/// of what the engineering bought. The road also says something its traffic does not: the ratio
/// of the line it had to take to the straight distance between the towns is a measurement of how
/// hard the country in between is, and hard country is dangerous country. Nothing here samples
/// terrain; the path was cut once, years ago, and its length has been sitting on the route ever
/// since.</para>
/// </remarks>
public sealed class TravelSystem : ISystem
{
    /// <summary>
    /// The share of journeys of each kind that goes wrong on ordinary ground, before anything
    /// about this particular year is counted.
    /// </summary>
    /// <remarks>
    /// Ordered by how much company the traveller keeps. A merchant moves with a caravan along a
    /// corridor other merchants use and someone's soldiers nominally patrol; a guest of an allied
    /// court travels at that court's expense and under its protection. A priest sent to preach
    /// among strangers and a pilgrim walking to a shrine have neither, and the pilgrim is often
    /// old on top of it.
    /// </remarks>
    private const double TradeHazard = 0.016;

    private const double VisitHazard = 0.010;

    private const double MissionHazard = 0.026;

    private const double PilgrimageHazard = 0.030;

    /// <summary>
    /// A journeyman walking between towns of his trade.
    /// </summary>
    /// <remarks>
    /// Between the merchant and the pilgrim, and for the reason the ordering of the others is what
    /// it is: he keeps less company than a caravan and more than a man walking to a shrine alone,
    /// since the roads he uses are the trade roads and the towns at both ends want him. He is also
    /// young, which the pilgrim often is not.
    /// </remarks>
    private const double WanderHazard = 0.022;

    /// <summary>A sailor's season along a coastal passage (#260).</summary>
    /// <remarks>
    /// <para>Below the merchant's base on purpose, because a sailor makes a voyage most years he is
    /// at sea and the base is only where the hazard starts: the distance toll and the hard-country
    /// ground of the passage sit on top of it, and afloat a mishap kills at
    /// <see cref="WaterFatality"/>. At the merchant's rate the panel lost 3.9% of its voyages and
    /// two sailors in five to the sea.</para>
    ///
    /// <para>The stated rate (the decision log for #260): over a thousand years on the five-seed
    /// panel, 10 voyages in 641 were lost, 1.6%, and about one sailor in five died at sea.</para>
    /// </remarks>
    private const double VoyageHazard = 0.012;

    /// <summary>The share of years a sailor with a passage to work goes to sea.</summary>
    /// <remarks>
    /// Most years, not every year. A sailor ashore was between ships, laid up with a wound, or
    /// kept home by the season; and one recorded journey a year is all this system writes for
    /// anybody, so the voyages a sailor makes are the years he shipped out, not every passage of
    /// the year.
    /// </remarks>
    private const double SailChance = 0.65;

    /// <summary>How much the lawlessness of the worse end adds on top.</summary>
    /// <remarks>
    /// Keyed to the worse of the two ends rather than the average, for the same reason the trade
    /// system takes the minimum of the two securities: a road is as safe as its unsafest stretch,
    /// and nobody is robbed on average. Weighted heavily enough that a country given over to
    /// brigands roughly triples the risk of crossing it — which is the point of the brigandage
    /// the unrest system raises, and until now it was a number that only ever moved a ledger.
    /// </remarks>
    private const double LawlessnessToll = 0.075;

    /// <summary>What a war between the traveller's realm and the far end adds.</summary>
    /// <remarks>
    /// Missions and visits already refuse to set out into a war. This is for the merchant, whose
    /// route stays open across a border its two realms are fighting over, and for a war declared
    /// after the traveller left.
    /// </remarks>
    private const double WartimeToll = 0.045;

    /// <summary>Distance at which a journey has paid its full distance toll, in world units.</summary>
    /// <remarks>
    /// Roughly the longest trade route the standard worlds sustain. Beyond it the toll stops
    /// growing: past a certain point a journey is simply "far", and the model has nothing finer
    /// to say than that.
    /// </remarks>
    private const double FullReach = 900.0;

    private const double DistanceToll = 0.030;

    /// <summary>What is left of the hazard on a cut track, and on an engineered road.</summary>
    /// <remarks>
    /// The track keeps the traveller out of the worst ground and off the wrong valley; the paved
    /// road adds the bridges, which is what removes the two places a crossing actually drowns
    /// people. Neither makes a road safe — brigands prefer a road, since that is where the goods
    /// are — so the remainder is a discount and not an exemption.
    /// </remarks>
    private const double TrackSafety = 0.80;

    private const double PavedSafety = 0.62;

    /// <summary>The detour ratio at which a road's country starts counting against it.</summary>
    /// <remarks>
    /// A road that runs near the straight line crossed country that put up no argument. One that
    /// runs half as far again crossed country that did, and the ground a road had to go round is
    /// ground a traveller can still fall off. Measured on seed 42: built roads range from 1.00 to
    /// 1.41, so this discriminates rather than labelling every road the same.
    /// </remarks>
    private const double EasyCountry = 1.10;

    private const double HardCountry = 1.45;

    private const double HardCountryToll = 0.40;

    /// <summary>Ceiling on a single journey's hazard, whatever the terms sum to.</summary>
    private const double WorstCase = 0.30;

    /// <summary>The share of mishaps that kills, by land and by water.</summary>
    /// <remarks>
    /// Most robberies leave the robbed alive — a corpse is worth nothing and brings soldiers. A
    /// ship in trouble is a different arithmetic, and its passengers do not get to walk home.
    /// </remarks>
    private const double LandFatality = 0.28;

    private const double WaterFatality = 0.55;

    /// <summary>The age past which a bad road is much more likely to be the end of it.</summary>
    private const int FrailAge = 55;

    private const double FrailFatality = 0.20;

    /// <summary>How often a robbery takes something the traveller personally owned.</summary>
    private const double PlunderChance = 0.35;

    /// <summary>The lawlessness at which a town is named as where the men came from.</summary>
    /// <remarks>
    /// Matched to the level the unrest system considers worth writing a brigandage event about, so
    /// that the chronicle only blames a place it has already told the reader had gone bad.
    /// </remarks>
    private const double BlamedBanditry = 0.30;

    /// <summary>How often a robbery in lawless country is pinned on the town it came out of.</summary>
    private const double BlameChance = 0.6;

    /// <summary>What went wrong, told twice.</summary>
    /// <remarks>
    /// The two halves are not interchangeable and one cannot be derived from the other. The
    /// chronicle says "came to grief on the way to Shche, when the ship was driven aground"; the
    /// obituary a year later says "died, of a wreck off the coast". A single string put in both
    /// slots produces one good line and one that reads "died, of when the ship was driven
    /// aground", which is the sort of thing that survives a demo.
    /// </remarks>
    internal readonly record struct Mishap(string Clause, string Death);

    /// <summary>How a journey ends badly on a road somebody keeps.</summary>
    internal static readonly Mishap[] RoadMishaps =
    {
        new("set upon on the road", "wounds taken on the road"),
        new("robbed at a crossing", "wounds taken at a crossing"),
        new("taken by armed men on the way", "violence on the road"),
    };

    /// <summary>How one ends badly in country with no road at all.</summary>
    internal static readonly Mishap[] WildMishaps =
    {
        new("lost in country nobody keeps", "exposure on the way"),
        new("caught by weather in the hills", "the weather in the hills"),
        new("of fever taken on the way", "a fever taken on the way"),
    };

    /// <summary>How one ends badly at sea.</summary>
    internal static readonly Mishap[] WaterMishaps =
    {
        new("in a storm off the coast", "a storm at sea"),
        new("when the ship was driven aground", "a wreck off the coast"),
        new("of thirst after a long calm", "thirst at sea"),
    };

    /// <summary>
    /// One leg of an itinerary, as far as a mishap needs to know about it: which route it was (or
    /// none, when the itinerary's own route has since vanished from the world), and the two
    /// settlements it runs between in travel order.
    /// </summary>
    internal readonly record struct Leg(TradeRoute? Route, EntityId FromSettlementId, EntityId ToSettlementId)
    {
        /// <summary>Whether this leg is the coastal stretch of the trip.</summary>
        internal bool Afloat => Route is { IsAtSea: true };
    }

    public string Name => "travel";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        IRng rng = world.Root.Fork(Name, year);

        foreach (Figure figure in world.LivingFigures)
        {
            if (figure.AgeIn(year) < Succession.MajorityAge) continue;
            if (figure.IsAwayAt(now)) continue;

            EntityId home = world.ResidenceOf(figure);
            if (home.IsNone) continue;

            if (LifeStories.Fitness(figure, year) <= 0.0)
            {
                var plan = Undertakings.DelayedJourney(world, figure, home, year);
                foreach (FigureInjury injury in figure.Injuries)
                {
                    if (injury.Year <= year && injury.IsRecovering(year)) injury.RecordTravelRestriction(year, plan);
                }
                continue;
            }

            IRng person = rng.Fork("figure", figure.Id.ToDiscriminator());
            Consider(world, figure, home, year, person);
        }
    }

    private static void Consider(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        FigureUndertaking? active = Undertakings.Current(figure);
        Undertakings.JourneyPlan? planned = Undertakings.NextJourney(world, figure, home, year);
        if (planned is not null)
        {
            Record(
                world,
                figure,
                planned.Value.Kind,
                year,
                home,
                planned.Value.DestinationId,
                planned.Value.ViaId,
                planned.Value.Purpose);
            return;
        }

        if (active is { Kind: UndertakingKind.Quest })
        {
            if (Quests.Next(world, figure, active, home, year) is { } lead) Seek(world, figure, active, lead, home, year);
            return;
        }

        // A named goal is a commitment. When its next step is not attempted this year, the
        // traveller does not quietly begin two other "current" ventures beside it.
        if (active is not null) return;
        if (!Undertakings.CanStart(figure, year)) return;

        if (TryTrade(world, figure, home, year, rng)) return;

        // A sailor's year is the sea's before it is his own. Like the merchant's and the
        // journeyman's, the gate costs no draw for anyone it does not apply to.
        if (TrySail(world, figure, home, year, rng)) return;

        // Work before devotion, and before a visit. A journeyman's road is his career rather
        // than an errand — it is how he finds a shop — so it takes precedence over the reasons
        // somebody with a shop already travels. Like the merchant's, the gate costs no draw for
        // everyone it does not apply to.
        if (TryWander(world, figure, home, year, rng)) return;

        if (TryMission(world, figure, home, year, rng)) return;
        if (TryPilgrimage(world, figure, home, year, rng)) return;
        TryVisit(world, figure, home, year, rng);
    }

    private static bool TryTrade(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        if (figure.Occupation != Occupation.Merchant) return false;

        var destinations = new List<TradeRoute>();
        foreach (TradeRoute route in TradeRoutes.From(world, home))
        {
            destinations.Add(route);
        }

        if (destinations.Count == 0) return false;
        if (!rng.Chance(0.28 + (figure.Disposition.Values.Mercantile * 0.22))) return false;

        TradeRoute chosen = rng.Pick(destinations);
        EntityId to = chosen.Other(home);
        if (to.IsNone || to == home) return false;

        // No named target: the destination already is the reason, and "traded to Shche along the
        // Aigionanvos–Shche route" tells a reader nothing the line did not already say.
        Record(world, figure, JourneyKind.Trade, year, home, to, chosen.Id, "on trade");
        return true;
    }

    /// <summary>
    /// A journeyman going to look for work in a town that could use his trade.
    /// </summary>
    /// <remarks>
    /// <para><b>Only a journeyman, which is the whole of the historical point.</b> An apprentice
    /// is bound and cannot leave; a master has a shop and does not want to. The man between the
    /// two travelled, and the word for his grade is the word for what he did — see
    /// <see cref="Grades"/>, where the same grade is the one that #251 will carry a craft along
    /// with.</para>
    ///
    /// <para><b>One hop along a trade route, to a town whose ground supports the trade.</b> The
    /// route graph is the engine's existing answer to "what can be reached from here", held to the
    /// one hop a craft's materials are held to, and
    /// <see cref="Crafts.Supports"/> is the one place that says whether a place could hold a trade
    /// at all. A journeyman walking to a town that cannot work his craft is a journeyman who
    /// walked for nothing.</para>
    ///
    /// <para><b>Including towns that do not practise it yet.</b> The gate is what the ground
    /// allows, not what the record already holds, so this is the path a craft can travel by: a
    /// wandering weaver who settles where nobody weaves has brought the loom with him. That the
    /// arrival is not yet a capability the town keeps is #251's work, and this is the mechanism it
    /// asks for rather than a second one invented beside it.</para>
    ///
    /// <para>Independence pulls, since it is the disposition that already decides how far a person
    /// goes against their household — and a man who leaves his father's town to find his own shop
    /// is doing exactly that.</para>
    /// </remarks>
    private static bool TryWander(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        if (figure.Craft == Craft.None) return false;
        if (figure.Grade != CraftGrade.Journeyman) return false;

        var towns = new List<Settlement>();
        foreach (TradeRoute route in TradeRoutes.From(world, home))
        {
            EntityId otherId = route.Other(home);
            if (otherId.IsNone || otherId == home) continue;
            if (!world.Settlements.Contains(otherId)) continue;

            Settlement other = world.Settlements[otherId];
            if (!other.IsActive) continue;
            // The ground, not the knowing (#251): a goldsmith may walk to a town that has never
            // worked gold, and that is how it comes to.
            if (!Crafts.GroundAllows(world, other, figure.Craft)) continue;

            towns.Add(other);
        }

        if (towns.Count == 0) return false;
        if (!rng.Chance(0.05 + (figure.Disposition.Independence * 0.05))) return false;

        Settlement chosen = rng.Pick(towns);

        // No named target, for the reason a merchant's trip has none: the town is the errand.
        // "Along the Aigionanvos-Shche route" would say nothing the line has not said, and the
        // trade he is looking for work in is already on his page.
        Record(
            world,
            figure,
            JourneyKind.Wandering,
            year,
            home,
            chosen.Id,
            EntityId.None,
            "in search of work");
        return true;
    }

    /// <summary>
    /// A sailor ships out along a coastal passage from his home port, and back.
    /// </summary>
    /// <remarks>
    /// <para><b>Only along a passage somebody's hulls sail</b> (<see cref="TradeRoutes.Sailed"/>),
    /// which is the same passage that let the port keep sailors at all. A port whose sea routes
    /// all closed, or whose realm and partners lost their yards, has nowhere to send him.</para>
    ///
    /// <para><b>The way is the passage itself.</b> A voyage is not routed through the cheapest
    /// path over the network the way a pilgrim's walk is: the ship sails the route it was loaded
    /// for. So it carries a one-leg itinerary on that route, which is also what puts any mishap
    /// on the water.</para>
    ///
    /// <para>Every grade sails: a ship's boy is at sea as surely as the master who commands
    /// him.</para>
    /// </remarks>
    private static bool TrySail(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        if (figure.Craft != Craft.Sailor) return false;

        var passages = new List<TradeRoute>();
        foreach (TradeRoute route in TradeRoutes.From(world, home))
        {
            if (!TradeRoutes.Sailed(route)) continue;

            EntityId otherId = route.Other(home);
            if (otherId.IsNone || otherId == home || !world.Settlements.Contains(otherId)) continue;
            if (!world.Settlements[otherId].IsActive) continue;

            passages.Add(route);
        }

        if (passages.Count == 0) return false;
        if (!rng.Chance(SailChance)) return false;

        TradeRoute chosen = rng.Pick(passages);
        EntityId to = chosen.Other(home);

        int roundTrip = DurationDays(world, home, to, chosen, year);
        var passage = new Itinerary(
            new[] { chosen.Id }, new[] { home, to }, Math.Max(1, roundTrip / 2));

        Record(world, figure, JourneyKind.Voyage, year, home, to, chosen.Id, "before the mast", passage);
        return true;
    }

    private static bool TryMission(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        bool clergy = figure.Occupation == Occupation.Clergy || figure.Holds(OfficeKind.HighPriest);
        if (!clergy) return false;
        if (figure.ReligionId.IsNone) return false;
        if (!rng.Chance(0.10 + (figure.Disposition.Values.Piety * 0.12))) return false;

        bool copies = rng.Chance(0.40);
        Settlement? destination = copies
            ? PickScriptorium(world, figure, home, rng)
            : PickCoReligionist(world, figure, home, rng);

        if (destination is null) return false;

        // A scribe is sent to a particular house, so the errand carries the monastery that made
        // the town worth the walk. When there is no monastery anywhere to send them to,
        // PickScriptorium has already handed back an ordinary town of the same communion — so the
        // journey is recorded as the thing it actually is, a circuit among co-religionists, rather
        // than as an errand to a library that does not exist.
        HolySite? scriptorium = copies ? Tomes.ScriptoriumAt(world, destination) : null;

        (EntityId via, string purpose) = scriptorium is not null
            ? (scriptorium.Id, "to fetch copies from")
            : (destination.ReligionId, "to preach among");

        Record(world, figure, JourneyKind.Mission, year, home, destination.Id, via, purpose);
        return true;
    }

    private static bool TryPilgrimage(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        if (figure.ReligionId.IsNone) return false;
        if (figure.Disposition.Values.Piety < 0.42) return false;
        if (!rng.Chance(0.03 + (figure.Disposition.Values.Piety * 0.08))) return false;

        var sites = new List<HolySite>();
        foreach (HolySite site in world.HolySites)
        {
            if (site.ReligionId != figure.ReligionId) continue;
            if (site.FoundedYear > year) continue;
            if (site.SettlementId.IsNone || site.SettlementId == home) continue;
            if (!world.Settlements.Contains(site.SettlementId)) continue;
            if (!world.Settlements[site.SettlementId].IsActive) continue;

            sites.Add(site);
        }

        if (sites.Count == 0) return false;

        HolySite chosen = rng.Pick(sites);
        Record(
            world, figure, JourneyKind.Pilgrimage, year, home, chosen.SettlementId,
            chosen.Id, "on pilgrimage to");
        return true;
    }

    private static bool TryVisit(
        WorldState world, Figure figure, EntityId home, int year, IRng rng)
    {
        if (figure.Occupation is not (Occupation.Court or Occupation.Official)) return false;
        if (!world.Civilizations.Contains(figure.CivilizationId)) return false;

        Civilization realm = world.Civilizations[figure.CivilizationId];
        if (realm.Allies.Count == 0) return false;
        if (!rng.Chance(0.06 + (figure.Disposition.Values.Tradition * 0.04))) return false;

        var hosts = new List<Civilization>();
        foreach (KeyValuePair<EntityId, int> pact in realm.Allies)
        {
            if (!world.Civilizations.Contains(pact.Key)) continue;

            Civilization ally = world.Civilizations[pact.Key];
            if (!ally.IsActive) continue;
            if (Diplomacy.Closed(world, realm.Id, ally.Id)) continue;
            if (!world.Settlements.Contains(ally.CapitalId)) continue;
            if (!world.Settlements[ally.CapitalId].IsActive) continue;
            if (ally.CapitalId == home) continue;

            hosts.Add(ally);
        }

        if (hosts.Count == 0) return false;

        Civilization host = rng.Pick(hosts);
        Record(
            world, figure, JourneyKind.Visit, year, home, host.CapitalId,
            host.Id, "as a guest of");
        return true;
    }

    private static Settlement? PickScriptorium(
        WorldState world, Figure figure, EntityId home, IRng rng)
    {
        var towns = new List<Settlement>();
        foreach (Settlement settlement in world.Settlements)
        {
            if (!settlement.IsActive || settlement.Id == home) continue;
            if (settlement.ReligionId != figure.ReligionId) continue;
            if (Diplomacy.Closed(world, figure.CivilizationId, settlement.CivilizationId)) continue;
            if (!Tomes.HasScriptorium(world, settlement)) continue;

            towns.Add(settlement);
        }

        return towns.Count == 0 ? PickCoReligionist(world, figure, home, rng) : rng.Pick(towns);
    }

    private static Settlement? PickCoReligionist(
        WorldState world, Figure figure, EntityId home, IRng rng)
    {
        var towns = new List<Settlement>();
        foreach (Settlement settlement in world.Settlements)
        {
            if (!settlement.IsActive || settlement.Id == home) continue;
            if (settlement.ReligionId != figure.ReligionId) continue;
            if (settlement.CivilizationId == figure.CivilizationId) continue;
            if (Diplomacy.Closed(world, figure.CivilizationId, settlement.CivilizationId)) continue;

            towns.Add(settlement);
        }

        return towns.Count == 0 ? null : rng.Pick(towns);
    }

    private static void Record(
        WorldState world,
        Figure figure,
        JourneyKind kind,
        int year,
        EntityId from,
        EntityId to,
        EntityId via,
        string purpose,
        Itinerary? way = null)
    {
        Journey journey = SetOut(world, figure, kind, year, from, to, via, way);

        // A wander is not an undertaking. Every other journey opens a named arc with progress
        // toward a goal, and a journeyman looking for a shop has no such goal — he has a grade.
        // Undertakings.PrepareJourney no longer has a silent fallback for a journey kind it does
        // not recognise (it throws instead, precisely so a mistake here fails loudly rather than
        // quietly filing a craftsman's road as a diplomatic embassy), so this exclusion is
        // load-bearing: a wander carries no via, and routing one into PrepareJourney would not
        // fall back to embassy any more — it would crash the tick.
        bool opened = false;
        FigureUndertaking? undertaking = kind is JourneyKind.Wandering or JourneyKind.Voyage
            ? null
            : Undertakings.PrepareJourney(world, figure, journey, year, out opened);

        // The road is rolled before the journey line is written and applied after it. Rolling
        // first is what lets the line say truthfully that this leg kept a vow or settled a trade;
        // applying after keeps the chronicle's order — the journey, then what befell it on the way.
        RoadRoll road = Roll(world, figure, journey, year);
        bool completes = undertaking is not null
            && Undertakings.WouldComplete(undertaking, road.Mishap);
        string? voice = undertaking is null
            ? null
            : Undertakings.JourneyVoice(undertaking, opened, completes);

        var extra = new List<EntityId> { from };
        if (!via.IsNone) extra.Add(via);

        var data = Chronicle.Data(("purpose", purpose), ("kind", kind.ToString()));
        if (kind == JourneyKind.Voyage) data[Narration.VoiceDataKey] = "voyage";
        if (voice is not null)
        {
            data[Narration.VoiceDataKey] = voice;
            int span = year - undertaking!.StartYear;
            if (completes && span > 0) data["years"] = Chronicle.Years(span);
        }

        world.Chronicle.Record(
            year,
            EventKind.JourneyMade,
            figure.Id,
            location: to,
            extra: extra.ToArray(),
            data: data,
            significance: Significance.Routine);

        Resolve(world, figure, journey, year, road);
        MaybeStay(world, figure, journey, year);
        if (undertaking is not null)
        {
            Undertakings.NoteJourney(
                world, figure, undertaking, journey, year, narrated: voice is not null && completes);
        }
    }

    private static Journey SetOut(
        WorldState world,
        Figure figure,
        JourneyKind kind,
        int year,
        EntityId from,
        EntityId to,
        EntityId via,
        Itinerary? way = null)
    {
        Itinerary? itinerary = way ?? Itineraries.Find(world, from, to, year);
        int durationDays = DurationDays(world, from, to, itinerary, year);
        Stamp departed = world.Now;
        Stamp expectedReturn = world.Config.Calendar.Plus(departed, durationDays);
        var journey = new Journey(
            kind, departed, from, to, via, durationDays, expectedReturn, itinerary);
        figure.Journeys.Add(journey);
        return journey;
    }

    /// <summary>
    /// One leg of a search for something left behind (#229).
    /// </summary>
    /// <remarks>
    /// Apart from <see cref="Record"/> because arriving is not enough here. The other goals advance
    /// with every safe arrival; this one advances with what was learned, which <see cref="Quests"/>
    /// decides. The road is the same road, and nobody settles where they went to ask a question.
    /// </remarks>
    private static void Seek(
        WorldState world, Figure figure, FigureUndertaking quest, Quests.Lead lead, EntityId home, int year)
    {
        Journey journey = SetOut(
            world, figure, JourneyKind.Quest, year, home, lead.DestinationId, quest.TargetId);

        world.Chronicle.Record(
            year,
            EventKind.JourneyMade,
            figure.Id,
            obj: quest.TargetId,
            location: lead.DestinationId,
            extra: lead.SubjectId.IsNone ? new[] { home } : new[] { home, lead.SubjectId },
            data: Chronicle.Data(
                ("purpose", "in search of something lost"),
                ("kind", nameof(JourneyKind.Quest)),
                (Narration.VoiceDataKey, lead.Leg switch
                {
                    QuestLeg.Ask => "questask",
                    QuestLeg.Read => "questread",
                    QuestLeg.Go => "questgo",
                    _ => "questsearch",
                })),
            significance: Significance.Routine);

        Resolve(world, figure, journey, year);
        Quests.NoteJourney(world, figure, quest, lead, journey, year);
    }

    /// <summary>
    /// Lets a journey end in staying, with the journey as the recorded cause.
    /// </summary>
    /// <remarks>
    /// <para><b>Membership follows residence, and it has to.</b> This is the design question the
    /// issue left open, and <see cref="WorldState.ResidenceOf"/> answers it: a figure whose recorded
    /// address is not held by their own realm is resolved back to their realm's capital. Settling
    /// somebody abroad without moving their membership would therefore write a move the engine
    /// immediately declines to honour — the exact silent relocation the residence work existed to
    /// remove. <c>Realms.TransferResidents</c> already sets the precedent in the other direction:
    /// when a town changes hands, the people standing in it change realm with it.</para>
    ///
    /// <para><b>What that costs is why the guards are wide.</b> Changing realm takes a person out
    /// of their old realm's succession pool and out of reach of its offices, so nobody is allowed
    /// to stay whose membership is load-bearing: not a ruler or a regent, not anyone holding an
    /// office, and not a member of the ruling house, whose claim is as much a tether as an office
    /// is. A married figure never stays either — a household moves as a household, which is
    /// <c>HouseholdSystem</c>'s rule and is not going to be reimplemented here from the road.</para>
    ///
    /// <para>A visit is deliberately excluded. A guest of an allied court goes home; that is what
    /// being a guest is, and admitting it here would make every diplomatic courtesy a coin flip
    /// over whether the realm keeps its envoy.</para>
    /// </remarks>
    private static void MaybeStay(WorldState world, Figure figure, Journey journey, int year)
    {
        if (journey.Outcome != JourneyOutcome.Returned) return;
        if (!figure.IsAlive) return;
        if (!CanStay(world, figure, journey)) return;

        Stamp arrived = world.Config.Calendar.Plus(
            new Stamp(journey.Year, journey.Day),
            Math.Max(1, (journey.DurationDays + 1) / 2));

        // Residence and realm membership still move at annual grain. A traveller whose outward
        // leg crosses the boundary cannot honestly be made a resident of the destination in the
        // year before they got there; deferring that state change wants a scheduled arrival, not a
        // backdated assignment. Such a journey therefore remains a visit and may winter over.
        if (arrived.Year != year) return;

        // Forked from the root by traveller and year, like the road roll and for the same reason:
        // whether somebody emigrates must not depend on how many draws choosing the destination
        // happened to cost.
        IRng stay = world.Root.Fork("travel.stay", figure.Id.ToDiscriminator()).Fork("year", year);
        if (!stay.Chance(StayChance(figure, journey))) return;

        Settlement destination = world.Settlements[journey.ToSettlementId];

        // Membership first, so the residence the helper writes is one the resolver will honour —
        // and rolled back if it does not, because a journey may only be recorded as ending in
        // staying when somebody actually stayed. `Houses.Settle` declines a move to an address the
        // figure already holds, which the resolved check above cannot see when the two disagree.
        EntityId wasRealm = figure.CivilizationId;
        figure.CivilizationId = destination.CivilizationId;

        // With household: whoever stayed behind at the old address — a spouse who did not make
        // the journey, children too young to have been posted or married anywhere — emigrates to
        // join the traveller rather than being left keeping a house the traveller has just given
        // up. A family reuniting at the new town is the ordinary reading of "settled there"; a
        // family permanently split by one member's journey is not, and was the previous default.
        if (!Houses.Settle(
            world, figure, destination.Id, ResidenceReason.Settled, year, withHousehold: true))
        {
            figure.CivilizationId = wasRealm;
            return;
        }

        journey.Outcome = JourneyOutcome.Stayed;
        journey.ReturnSettlementId = destination.Id;

        // They did not walk the return leg. The dated end and duration are the arrival at the new
        // home, rather than a return they never made.
        journey.DurationDays = Math.Max(1, (journey.DurationDays + 1) / 2);
        journey.ReturnYear = arrived.Year;
        journey.ReturnDay = arrived.Day;
    }

    /// <summary>Whether this traveller could stay at all, before any dice are thrown.</summary>
    private static bool CanStay(WorldState world, Figure figure, Journey journey)
    {
        if (journey.Kind == JourneyKind.Visit) return false;
        if (!world.Settlements.Contains(journey.ToSettlementId)) return false;

        Settlement destination = world.Settlements[journey.ToSettlementId];
        if (!destination.IsActive) return false;
        if (destination.Id == world.ResidenceOf(figure)) return false;
        if (destination.Id == figure.ResidenceSettlementId) return false;
        if (!world.Civilizations.Contains(destination.CivilizationId)) return false;
        if (!world.Civilizations[destination.CivilizationId].IsActive) return false;

        // A household is not abandoned from the road.
        if (!figure.SpouseId.IsNone) return false;

        // An office is a tether, and Offices already owns where its holders live.
        if (figure.CurrentOffice is not null) return false;
        if (Succession.HoldsAThrone(world, figure)) return false;

        // So is a claim. Somebody the succession may need is not going to keep a shop abroad.
        if (world.Civilizations.Contains(figure.CivilizationId))
        {
            Civilization realm = world.Civilizations[figure.CivilizationId];
            if (realm.RegentId == figure.Id) return false;
            if (!figure.DynastyId.IsNone && figure.DynastyId == realm.RulingDynastyId) return false;
        }

        return true;
    }

    /// <summary>
    /// How likely this particular traveller is to stay where they have just arrived.
    /// </summary>
    /// <remarks>
    /// Read off the disposition the journey was already chosen by, so the merchant who travels
    /// because he is mercantile is the merchant likeliest to settle where the business is, and the
    /// pilgrim who walked because he is pious is the one likeliest to remain at the shrine. Small
    /// in every case: a life with a home in it is the point, and a world where a tenth of all
    /// journeys ended in emigration would have no homes in it at all.
    /// </remarks>
    private static double StayChance(Figure figure, Journey journey) => journey.Kind switch
    {
        JourneyKind.Trade => 0.010 + (0.020 * figure.Disposition.Values.Mercantile),
        JourneyKind.Mission => 0.020 + (0.030 * figure.Disposition.Values.Piety),
        JourneyKind.Pilgrimage => 0.008 + (0.022 * figure.Disposition.Values.Piety),

        // The one journey whose purpose is to find somewhere else to live, so it is the one whose
        // stay rate is not small by design. A journeyman who found a shop stayed in the town that
        // gave it to him — that is what the wander-years were for — and still four such trips in
        // five end at his father's hearth, which keeps the caveat above true: a life with a home
        // in it remains the ordinary case.
        JourneyKind.Wandering => 0.10 + (0.10 * figure.Disposition.Independence),

        // A sailor paid off in a foreign port sometimes signed on there and never came home. Rarer
        // than a merchant settling where his business is: the ship was going back, and so was he.
        JourneyKind.Voyage => 0.006 + (0.010 * figure.Disposition.Independence),
        _ => 0.0,
    };

    /// <summary>
    /// Rolls the road against the traveller, and writes what it did to them.
    /// </summary>
    /// <remarks>
    /// Called for every journey and does nothing at all for the great majority. A mishap is
    /// recorded as its own event so that a life page reads "travelled to Shche" in most years and
    /// "came to grief on the way to Shche" in the year it mattered, rather than the reader having
    /// to notice a changed field on an otherwise identical line.
    ///
    /// <para><b>A mishap happens on one leg.</b> A journey of more than one hop is not equally
    /// exposed along its whole length — a paved corridor and a stretch of open country between the
    /// same two towns are not the same risk — so before anything is decided about what befell the
    /// traveller, one leg of their actual itinerary is chosen to be where it happened. Everything
    /// downstream (afloat or ashore, the flavour of the mishap, where it is chronicled) reads that
    /// leg, rather than asking <see cref="TradeRoutes.Between"/> a question a multi-hop trip was
    /// never answering — that query looks for one corridor joining the two endpoints directly, and
    /// says nothing when a journey has to change roads along the way, which described almost every
    /// long trip once the route network could be searched past one hop.</para>
    /// </remarks>
    internal static void Resolve(WorldState world, Figure figure, Journey journey, int year) =>
        Resolve(world, figure, journey, year, Roll(world, figure, journey, year));

    /// <summary>The road's verdict on one journey, decided before any of it is written down.</summary>
    /// <param name="Road">The stream the hazard was drawn from; its later draws decide the rest.</param>
    internal readonly record struct RoadRoll(IRng Road, Leg? Leg, bool Afloat, bool Mishap);

    /// <summary>
    /// Draws whether a journey goes wrong, and on which leg, without recording anything.
    /// </summary>
    internal static RoadRoll Roll(WorldState world, Figure figure, Journey journey, int year)
    {
        // Forked from the root by traveller and year rather than drawn from the stream that chose
        // the destination, so that adding a holy site or a trade route — either of which changes
        // how many draws the choice above costs — cannot decide whether some unrelated traveller
        // in another realm came home that year.
        IRng road = world.Root.Fork("travel.road", figure.Id.ToDiscriminator()).Fork("year", year);

        // A separate substream, forked the same way but under its own purpose, so choosing which
        // leg a mishap falls on never shifts the position of a single draw on `road` — the hazard
        // roll, the fatality roll and the plunder roll all land on the same draw of `road` whether
        // or not this stream is ever touched.
        IRng legChoice = world.Root.Fork("travel.mishap-leg", figure.Id.ToDiscriminator()).Fork("year", year);
        Leg? leg = ChosenLeg(world, journey, legChoice);
        bool afloat = leg is { } chosen && chosen.Afloat;

        double hazard = Hazard(world, figure, journey, afloat);
        return new RoadRoll(road, leg, afloat, road.Chance(hazard));
    }

    private static void Resolve(
        WorldState world, Figure figure, Journey journey, int year, RoadRoll roll)
    {
        if (!roll.Mishap) return;

        IRng road = roll.Road;
        Leg? leg = roll.Leg;
        bool afloat = roll.Afloat;
        Mishap mishap = WhatHappened(world, journey, leg, afloat, road);

        journey.Outcome = JourneyOutcome.Waylaid;

        world.Chronicle.Record(
            year,
            EventKind.JourneyWaylaid,
            figure.Id,
            obj: figure.DynastyId,
            location: journey.ToSettlementId,
            extra: Where(journey, leg),
            data: Chronicle.Data(("cause", mishap.Clause), ("kind", journey.Kind.ToString())));

        double fatal = afloat ? WaterFatality : LandFatality;
        if (figure.AgeIn(year) >= FrailAge) fatal += FrailFatality;

        if (road.Chance(fatal) && world.History?.Spares(figure, year) != true)
        {
            journey.Outcome = JourneyOutcome.Lost;
            journey.ReturnSettlementId = EntityId.None;
            journey.ReturnYear = null;
            journey.ReturnDay = null;

            // Indexed on the place they were going as well as on their house: a death on the road
            // to somewhere is part of that somewhere's record of what its roads were like.
            Houses.Die(
                world,
                figure,
                year,
                afloat ? DeathCause.LostAtSea : DeathCause.Accident,
                detail: mishap.Death,
                extra: new[] { journey.ToSettlementId });

            return;
        }

        // Robbed and alive. If they had something of their own worth taking, it is gone — which is
        // the one way an artifact in this world leaves a settlement without an army arriving.
        if (!afloat && road.Chance(PlunderChance))
        {
            Treasures.LoseCarried(
                world, figure, year, "taken from its keeper on the road", LossFate.Taken, road);
        }
    }

    /// <summary>The share of journeys like this one that go wrong, in [0, <see cref="WorstCase"/>].</summary>
    /// <remarks>
    /// <paramref name="afloat"/> is the caller's own answer for whether the leg a mishap would fall
    /// on is a coastal one — the same answer <see cref="Resolve"/> uses afterward to price the
    /// fatality and decide whether there is anything left to plunder. Deciding it twice, once here
    /// and once there, would risk the two disagreeing about whether the traveller was ever on
    /// water; asking the caller instead makes that impossible.
    /// </remarks>
    private static double Hazard(WorldState world, Figure figure, Journey journey, bool afloat)
    {
        double hazard = journey.Kind switch
        {
            JourneyKind.Trade => TradeHazard,
            JourneyKind.Visit => VisitHazard,
            JourneyKind.Mission => MissionHazard,
            JourneyKind.Wandering => WanderHazard,
            JourneyKind.Voyage => VoyageHazard,
            _ => PilgrimageHazard,
        };

        // Brigandage is a fact about the country either end sits in. A sea passage crosses none of
        // it — pirates are not modelled, and pretending the roads' lawlessness follows a ship out
        // to water would be borrowing a number from a place it does not describe.
        if (!afloat)
        {
            hazard += Lawlessness(world, journey) * LawlessnessToll;
        }

        hazard += Reach(world, journey) * DistanceToll;

        if (Warring(world, figure, journey)) hazard += WartimeToll;

        double ground = Ground(world, journey.Itinerary, Reach(world, journey) * FullReach, journey.Year);
        return DetMath.Clamp01(Math.Min(hazard * ground, WorstCase));
    }

    /// <summary>How lawless the worse of the two ends is, in [0, 1].</summary>
    private static double Lawlessness(WorldState world, Journey journey)
    {
        double worst = 0.0;

        foreach (EntityId end in new[] { journey.FromSettlementId, journey.ToSettlementId })
        {
            if (!world.Settlements.Contains(end)) continue;

            worst = Math.Max(worst, world.Settlements[end].Banditry);
        }

        return DetMath.Clamp01(worst);
    }

    /// <summary>How far this journey is, as a share of <see cref="FullReach"/>.</summary>
    private static double Reach(WorldState world, Journey journey)
    {
        if (!world.Settlements.Contains(journey.FromSettlementId)) return 0.0;
        if (!world.Settlements.Contains(journey.ToSettlementId)) return 0.0;

        Settlement from = world.Settlements[journey.FromSettlementId];
        Settlement to = world.Settlements[journey.ToSettlementId];

        return DetMath.Clamp01(
            world.Distance(from.X, from.Z, to.X, to.Z) / FullReach);
    }

    /// <summary>The round-trip time charged by the way that existed when the traveller set out.</summary>
    /// <remarks>
    /// Reads the itinerary's summed one-way legs when one was found — a journey of more than one
    /// route no longer prices itself by the straight line between its ends. When none was found
    /// (the pair is unreached, or the search never ran) this falls back to the direct line at plain
    /// overland pace, exactly as every journey did before the network could be searched past one
    /// hop.
    /// </remarks>
    internal static int DurationDays(
        WorldState world,
        EntityId fromId,
        EntityId toId,
        Itinerary? itinerary,
        int year)
    {
        if (!world.Settlements.Contains(fromId) || !world.Settlements.Contains(toId)) return 2;

        if (itinerary is null || itinerary.RouteIds.Count == 0)
        {
            Settlement from = world.Settlements[fromId];
            Settlement to = world.Settlements[toId];
            double direct = Itineraries.OverlandDistance(world, from, to);
            return DurationDays(direct, world.Config.UnitsPerTravelDay, TradeRouteMode.Overland, null);
        }

        return Math.Max(2, itinerary.OneWayDays * 2);
    }

    /// <summary>
    /// The round-trip time charged by a single corridor's way, for a corridor already in hand.
    /// </summary>
    internal static int DurationDays(
        WorldState world,
        EntityId fromId,
        EntityId toId,
        TradeRoute? corridor,
        int year)
    {
        if (!world.Settlements.Contains(fromId) || !world.Settlements.Contains(toId)) return 2;

        Settlement from = world.Settlements[fromId];
        Settlement to = world.Settlements[toId];
        double distance = world.Distance(from.X, from.Z, to.X, to.Z);
        TradeRouteMode mode = corridor?.Mode ?? TradeRouteMode.Overland;
        RoadGrade? grade = null;

        if (corridor?.Road is Road road && road.BuiltYear <= year)
        {
            distance = road.Length;
            grade = road.PavedYear is int pavedYear && pavedYear <= year
                ? RoadGrade.Paved
                : RoadGrade.Track;
        }
        else if (corridor?.WayAt(year) is { } way)
        {
            distance = way.Length;
            mode = way.Mode;
        }

        return DurationDays(distance, world.Config.UnitsPerTravelDay, mode, grade);
    }

    /// <summary>Pure duration term, exposed so a surface upgrade can be pinned without dice.</summary>
    internal static int DurationDays(
        double oneWayDistance,
        double unitsPerTravelDay,
        TradeRouteMode mode,
        RoadGrade? grade)
    {
        double pace = TravelPace.Pace(unitsPerTravelDay, mode, grade);

        return Math.Max(2, (int)Math.Ceiling((Math.Max(0.0, oneWayDistance) * 2.0) / pace));
    }

    /// <summary>True when the traveller's own realm is fighting the one they are travelling into.</summary>
    private static bool Warring(WorldState world, Figure figure, Journey journey)
    {
        if (!world.Settlements.Contains(journey.ToSettlementId)) return false;

        Settlement destination = world.Settlements[journey.ToSettlementId];
        if (destination.IsOccupied) return true;

        return Diplomacy.AtWar(world, figure.CivilizationId, destination.CivilizationId);
    }

    /// <summary>
    /// What the ground the whole itinerary crosses does to the hazard, as a multiplier.
    /// </summary>
    /// <remarks>
    /// <para>Open country is the baseline, because most journeys in this world cross ground nobody
    /// has ever spent anything on. A cut road is a discount on that; the country the road had to
    /// bend through gives some of the discount back.</para>
    ///
    /// <para><b>Weighted across every leg of the way, by how much of it each leg actually is.</b> A
    /// pilgrimage that crosses two paved routes and one stretch of open country between them is not
    /// as safe as a paved road and not as exposed as open country either — it is mostly the one and
    /// partly the other, in the proportion the legs' own lengths say. A direct, single-route journey
    /// is the special case of one leg, and reduces to exactly the corridor's own surface and its own
    /// detour ratio: the number this returned before an itinerary could have more than one leg.</para>
    ///
    /// <para>Reading a leg's <see cref="Road.Length"/> costs nothing: the path was searched once
    /// when the road was built and the number has been sitting on the route ever since. This is the
    /// whole of the engine's use of road geometry, and it is a use the route's traffic could not
    /// have served — traffic says how much is carried, not how far round the carrying has to go.
    /// A leg with no road yet contributes its straight-line stretch at open-country safety, the same
    /// answer a lone unroaded corridor always gave. In a world with real ways it contributes the way
    /// its travellers take.</para>
    /// </remarks>
    internal static double Ground(WorldState world, Itinerary? itinerary, double direct, int year)
    {
        if (itinerary is null || itinerary.RouteIds.Count == 0) return 1.0;

        double weightedSurface = 0.0;
        double actualLength = 0.0;

        for (int i = 0; i < itinerary.RouteIds.Count; i++)
        {
            EntityId routeId = itinerary.RouteIds[i];
            TradeRoute? leg = world.TradeRoutes.Contains(routeId) ? world.TradeRoutes[routeId] : null;

            double legDirect = LegDistance(world, itinerary.SettlementIds[i], itinerary.SettlementIds[i + 1]);
            (double surface, double length) = LegGround(leg, legDirect, year);

            weightedSurface += surface * length;
            actualLength += length;
        }

        return CombineGround(weightedSurface, actualLength, direct);
    }

    /// <summary>The single-corridor case: one leg, straight from origin to destination.</summary>
    internal static double Ground(TradeRoute? corridor, double direct, int year)
    {
        (double surface, double length) = LegGround(corridor, direct, year);
        return CombineGround(surface * length, length, direct);
    }

    /// <summary>A leg's own safety and the length it contributes, before the legs are combined.</summary>
    private static (double Surface, double Length) LegGround(TradeRoute? leg, double legDirect, int year)
    {
        if (leg?.Road is Road road && road.BuiltYear <= year)
        {
            double surface = road.Grade == RoadGrade.Paved ? PavedSafety : TrackSafety;
            return (surface, road.Length);
        }

        return (1.0, leg?.WayAt(year)?.Length ?? legDirect);
    }

    /// <summary>The detour toll, applied once to the itinerary's actual length against the direct line.</summary>
    private static double CombineGround(double weightedSurface, double actualLength, double direct)
    {
        if (actualLength <= 0.0) return 1.0;

        double surface = weightedSurface / actualLength;
        if (direct <= 1.0) return surface;

        double detour = actualLength / direct;
        double country = DetMath.Clamp01((detour - EasyCountry) / (HardCountry - EasyCountry));

        return surface * (1.0 + (country * HardCountryToll));
    }

    /// <summary>The straight-line distance between two settlements, or zero when either is unknown.</summary>
    private static double LegDistance(WorldState world, EntityId a, EntityId b)
    {
        if (!world.Settlements.Contains(a) || !world.Settlements.Contains(b)) return 0.0;

        Settlement sa = world.Settlements[a];
        Settlement sb = world.Settlements[b];
        return world.Distance(sa.X, sa.Z, sb.X, sb.Z);
    }

    /// <summary>
    /// The one leg of the itinerary a mishap is charged to, or null when the journey has no
    /// itinerary at all.
    /// </summary>
    /// <remarks>
    /// <para>Weighted by how much of the trip each leg actually is — the same per-leg length
    /// <see cref="Ground"/> already weights each leg's surface by, read via <see cref="LegGround"/>
    /// rather than a second notion of "how long is this leg" that could quietly drift from the
    /// hazard's own geography. A longer leg is more of the journey, so it is more likely to be
    /// where the journey went wrong.</para>
    ///
    /// <para>Draws from its own substream, forked by the caller under a purpose that names this
    /// concern and no other, so that adding or removing a leg from an itinerary cannot perturb the
    /// hazard, fatality or plunder draws made on the traveller's <c>travel.road</c> stream.</para>
    /// </remarks>
    private static Leg? ChosenLeg(WorldState world, Journey journey, IRng rng)
    {
        Itinerary? itinerary = journey.Itinerary;
        if (itinerary is null || itinerary.RouteIds.Count == 0) return null;

        var legs = new Leg[itinerary.RouteIds.Count];
        var lengths = new double[itinerary.RouteIds.Count];
        var indices = new int[itinerary.RouteIds.Count];

        for (int i = 0; i < itinerary.RouteIds.Count; i++)
        {
            EntityId routeId = itinerary.RouteIds[i];
            TradeRoute? route = world.TradeRoutes.Contains(routeId) ? world.TradeRoutes[routeId] : null;
            EntityId fromId = itinerary.SettlementIds[i];
            EntityId toId = itinerary.SettlementIds[i + 1];

            double legDirect = LegDistance(world, fromId, toId);
            (_, double length) = LegGround(route, legDirect, journey.Year);

            legs[i] = new Leg(route, fromId, toId);
            lengths[i] = length;
            indices[i] = i;
        }

        int chosen = rng.PickWeighted(indices, i => lengths[i]);
        return legs[chosen];
    }

    /// <summary>What the chronicle says happened, in the traveller's own year.</summary>
    /// <remarks>
    /// A robbery is blamed on a lawless town whenever one of the settlements the itinerary actually
    /// passes through is lawless enough, whether or not it is either end of the trip. Otherwise the
    /// mishap reads as a road mishap exactly when there is a real leg to charge it to — which is
    /// every time an itinerary was found — and as a wilderness mishap only in the one case left
    /// once <see cref="World.Itineraries.Find"/> could search past a single hop: no itinerary
    /// exists at all, because the destination could not be reached over the network and the
    /// journey fell back to the straight line between its ends.
    /// </remarks>
    private static Mishap WhatHappened(WorldState world, Journey journey, Leg? leg, bool afloat, IRng rng)
    {
        if (afloat) return rng.Pick(WaterMishaps);

        // Named when one of the towns the trip actually passes through is visibly lawless, because
        // then the chronicle can say where the men came from — and it is the only line in the
        // world that ties a robbery to the town whose grievance produced the robbers. Otherwise the
        // road is simply not safe and nobody knows whose men they were.
        Settlement? lawless = Lawless(world, journey);
        if (lawless is not null && rng.Chance(BlameChance))
        {
            return new Mishap(
                "set upon by brigands out of " + lawless.Name,
                "wounds taken on the road");
        }

        return leg is null ? rng.Pick(WildMishaps) : rng.Pick(RoadMishaps);
    }

    /// <summary>
    /// The most lawless settlement the itinerary actually passes through, if any is lawless enough
    /// to be blamed.
    /// </summary>
    /// <remarks>
    /// Reads every settlement the itinerary names, not just its two ends — a robbery three towns
    /// along the way can be blamed on the lawless town it actually passed, not only on where the
    /// traveller started or where they were headed. Falls back to just the two ends when there is
    /// no itinerary, exactly as before <see cref="World.Itineraries.Find"/> existed. Settlements are
    /// walked in the itinerary's own travel order, so a tie between two equally lawless towns is
    /// always broken toward whichever the traveller reached first — deterministic, and never a
    /// function of iteration order over anything unordered.
    /// </remarks>
    private static Settlement? Lawless(WorldState world, Journey journey)
    {
        Settlement? worst = null;
        IReadOnlyList<EntityId> ends = journey.Itinerary is { } itinerary
            ? itinerary.SettlementIds
            : new[] { journey.FromSettlementId, journey.ToSettlementId };

        foreach (EntityId end in ends)
        {
            if (!world.Settlements.Contains(end)) continue;

            Settlement settlement = world.Settlements[end];
            if (settlement.Banditry < BlamedBanditry) continue;
            if (worst is null || settlement.Banditry > worst.Banditry) worst = settlement;
        }

        return worst;
    }

    /// <summary>
    /// The settlement nearer the mishap and the route it fell on, so the mishap lands on their
    /// pages too.
    /// </summary>
    /// <remarks>
    /// The nearer end of the chosen leg, in travel order — not always <see
    /// cref="Journey.FromSettlementId"/>. On a three-hop pilgrimage the origin can be a hundred
    /// leagues from the leg a mishap actually fell on; the settlement the traveller had most
    /// recently left when it happened is the one honest answer to "where", since they were waylaid
    /// somewhere along that leg and had not yet reached its far end. Falls back to the origin alone
    /// when there is no itinerary to name a leg with.
    /// </remarks>
    private static EntityId[] Where(Journey journey, Leg? leg) =>
        leg is { } chosen
            ? chosen.Route is { } route
                ? new[] { chosen.FromSettlementId, route.Id }
                : new[] { chosen.FromSettlementId }
            : new[] { journey.FromSettlementId };
}
