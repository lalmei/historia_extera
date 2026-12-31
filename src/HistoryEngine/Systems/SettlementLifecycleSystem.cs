using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Turns population changes into events: promotions, decline, fortification, abandonment, and
/// the fall of civilizations that lose everything.
/// </summary>
/// <remarks>
/// Runs immediately after <see cref="PopulationSystem"/>, and depends on that ordering — it
/// reads the populations written this year. That dependency is why
/// <see cref="Simulator.SystemOrder"/> is part of the config hash.
///
/// <para>Nothing is ever deleted. An abandoned settlement keeps its id and gains an
/// <see cref="Settlement.AbandonedYear"/>; a fallen civilization keeps its entire history and
/// gains an <see cref="Civilization.EndedYear"/>. Every event that referenced them still
/// resolves in the viewer, which is the whole point of a chronicle.</para>
/// </remarks>
public sealed class SettlementLifecycleSystem : ISystem
{
    /// <summary>Population at or below which a settlement is given up outright.</summary>
    private const int AbandonmentThreshold = 12;

    /// <summary>
    /// Fraction of its own peak below which a long-declining settlement is finished.
    /// </summary>
    /// <remarks>
    /// Relative to the settlement's own history rather than an absolute headcount. An absolute
    /// floor has to be calibrated against carrying capacity, and gets it wrong at both ends: too
    /// low and nothing is ever abandoned because the logistic curve flattens before reaching it,
    /// too high and thriving small villages are condemned. "Has lost two thirds of the people it
    /// once had, and is still losing them" is the condition that actually describes a dying place.
    /// </remarks>
    private const double FatalDeclineFraction = 0.45;

    /// <summary>
    /// Peak population at which a settlement endures decline for <see cref="LargePlacePatience"/>
    /// times as long before it is given up.
    /// </summary>
    /// <remarks>
    /// <para>This replaces an absolute ceiling of four hundred people, below which a settlement had
    /// to fall before a long decline could finish it. The intent was right — a large town is not
    /// abandoned quietly — but an absolute floor beside a relative test reintroduces exactly the
    /// failure the relative test was written to avoid, and it did: anything that had ever grown
    /// past about nine hundred people could no longer be abandoned at all, because the relative
    /// test fires at 45% of peak and the ceiling demanded far less than that.</para>
    ///
    /// <para>The effect was total rather than marginal. Over a five-century run, twenty-one
    /// settlements met the decline test — several having lost two thirds of their people and stayed
    /// that way for a hundred and forty years — and every one of the twenty-one was held back by
    /// this constant alone. Across a thousand-year run of four hundred and thirty-three
    /// settlements, nothing was ever abandoned. Plague, famine, disaster and war all reduced
    /// populations that the lifecycle could then never finish, so the one system that removes
    /// settlements could not reach any of them.</para>
    ///
    /// <para>Scaling the tolerance keeps the intent and drops the veto: a city takes two or three
    /// generations of sustained decline to give up where a hamlet takes fifteen years, and both can
    /// still die. Measured against what it once was rather than what it is now, since a dying
    /// city's current population is on its way through every tier below it.</para>
    /// </remarks>
    private const double LargePlacePeak = 6000.0;

    /// <summary>How much longer the largest settlements hold on. See <see cref="LargePlacePeak"/>.</summary>
    private const double LargePlacePatience = 3.0;

    /// <summary>
    /// Years of depression after which a shrunken settlement is given up.
    /// </summary>
    /// <remarks>
    /// Fifteen years, not the twenty-five a full generation would suggest. Marginal settlements
    /// historically emptied after one or two bad decades rather than after thirty years of
    /// stubbornness, and at 25 the condition was so rare that a three-century chronicle contained no
    /// abandonment at all — the feature existed but never appeared. Tradition still stretches it
    /// toward a generation for peoples attached to their ancestral sites.
    /// </remarks>
    private const int FatalDeclineYears = 15;

    /// <summary>
    /// How far back a shrunken place is compared with itself, to tell one that comes back from one that is finished.
    /// </summary>
    /// <remarks>Long enough that a good harvest or two in a dying town does not pass for a recovery.</remarks>
    private const int RecoveryYears = 10;

    /// <summary>Yearly chance a town or city builds walls, scaled by its culture's aggression.</summary>
    private const double FortificationChance = 0.04;

    /// <summary>
    /// How far survivors will carry themselves to reach somewhere still standing.
    /// </summary>
    /// <remarks>
    /// Further than a plague spreads by casual contact (950) and short of the reach of organised
    /// trade (1600): the distance a family covers on foot with what it can carry.
    /// </remarks>
    private const double RefugeRange = 1200.0;

    /// <summary>
    /// Share of the survivors that arrives somewhere the world still counts.
    /// </summary>
    /// <remarks>
    /// Not one, deliberately. The rest die on the road, scatter to steadings below the size this
    /// engine models, or leave for somewhere it does not reach. A conservation law here would also
    /// be a false precision, since the far larger loss — the slide from peak to the point of
    /// abandonment — is unattributed capacity shrinkage that goes nowhere at all.
    /// </remarks>
    private const double ArrivingShare = 0.6;

    /// <summary>How many settlements the survivors split between, nearest first.</summary>
    private const int RefugeCount = 3;

    public string Name => "settlement-lifecycle";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;

        IRng rng = world.Root.Fork(Name, year);

        foreach (Civilization civilization in world.ActiveCivilizations())
        {
            Culture culture = world.CultureOf(civilization);
            int survivingSettlements = 0;

            foreach (Settlement settlement in world.ActiveSettlementsOf(civilization))
            {
                string? fate = FateOf(world, settlement, culture, year);
                if (world.History?.Hold(settlement, failing: fate is not null) != true && fate is not null)
                {
                    Abandon(world, settlement, year, world.Features.WhyFailing(settlement, year) ?? world.Peoples?.Early?.WhyFailing(settlement, year) ?? fate);
                    continue;
                }

                survivingSettlements++;
                ApplyTierChange(world, settlement, year);
                MaybeFortify(world, settlement, civilization, year, rng);
            }

            if (survivingSettlements == 0)
            {
                // Shared with the war systems, so a realm that starves and one that is conquered
                // leave the world in the same state. See Realms.Fall.
                Realms.Fall(world, civilization, year);
            }
        }
    }

    /// <summary>
    /// Whether a settlement is finished, and why. Null means it survives.
    /// </summary>
    /// <remarks>
    /// Tradition stretches the tolerance for a long decline: a people attached to its ancestral
    /// sites holds on to a dying town well past the point a pragmatic one would walk away. It
    /// cannot save a settlement that has actually emptied.
    ///
    /// <para>This is the load-bearing use of <see cref="CultureValues.Tradition"/> — before
    /// Milestone 4 the trait was exported and read by nothing.</para>
    /// </remarks>
    internal static string? FateOf(WorldState world, Settlement settlement, Culture culture, int year)
    {
        if (settlement.Population <= AbandonmentThreshold) return "hardship";

        // 1.0 at no tradition, 1.8 at full — worth roughly another fifteen years of clinging on.
        double patience = DetMath.Lerp(1.0, 1.8, culture.Values.Tradition);

        // And a great city outlasts a hamlet by two or three generations more.
        double weight = DetMath.Lerp(
            1.0,
            LargePlacePatience,
            DetMath.InverseLerp(0.0, LargePlacePeak, settlement.PeakPopulation));

        int tolerance = (int)(FatalDeclineYears * patience * weight);

        bool shrunken = settlement.Population < settlement.PeakPopulation * FatalDeclineFraction;

        if (shrunken && settlement.YearsDepressed >= tolerance && !IsRecovering(world, settlement, year, tolerance))
        {
            return "years of decline";
        }

        return null;
    }

    /// <summary>
    /// Whether a place has more people than ten years before, or than when the wait to give it up began.
    /// </summary>
    /// <remarks>
    /// <para>It holds the end back and does not reset <see cref="Settlement.YearsDepressed"/>, which has to run on through
    /// a slow recovery or nothing would ever be given up. A town that comes back is left alone, and one that has nothing
    /// to show for all those years has no patience left.</para>
    ///
    /// <para>Both are asked. Before, 19 of the 24 towns given up over eight seeds were growing. With the ten years alone, a
    /// city that had climbed from four thousand people to ten was still given up after one setback.</para>
    ///
    /// <para>Read from the last reading of each year, which the state of a saved world already keeps.</para>
    /// </remarks>
    private static bool IsRecovering(WorldState world, Settlement settlement, int year, int wait)
    {
        double? last = world.Series.At(settlement.Id, Measures.Population, year - 1);
        return last > world.Series.At(settlement.Id, Measures.Population, year - 1 - RecoveryYears)
            || last > world.Series.At(settlement.Id, Measures.Population, year - 1 - wait);
    }

    private static void ApplyTierChange(WorldState world, Settlement settlement, int year)
    {
        SettlementTier tier = SettlementTiers.ForPopulation(settlement.Population);
        if (tier == settlement.Tier) return;

        EventKind kind = tier > settlement.Tier
            ? EventKind.SettlementPromoted
            : EventKind.SettlementDeclined;

        settlement.Tier = tier;

        world.Chronicle.Record(
            year,
            kind,
            settlement.Id,
            obj: settlement.CivilizationId,
            location: settlement.RegionId,
            data: Chronicle.Data(
                ("tier", SettlementTiers.Label(tier)),
                ("population", settlement.Population.ToString(CultureInfo.InvariantCulture)),
                ("reckoned", Reckoned(settlement.Population))));
    }

    /// <summary>
    /// A head count the way a chronicler gives one: "some 4,000", not "some 4007".
    /// </summary>
    /// <remarks>
    /// The exact figure stays in <c>population</c>. Nobody in the world being described counted
    /// to the soul, and a round number is also the one a reader can hold on to.
    /// </remarks>
    internal static string Reckoned(int population)
    {
        int step = population < 1000 ? 10 : 100;
        int rounded = Math.Max(step, (population + (step / 2)) / step * step);
        return rounded.ToString("N0", CultureInfo.InvariantCulture);
    }

    private static void MaybeFortify(
        WorldState world, Settlement settlement, Civilization civilization, int year, IRng rng)
    {
        if (settlement.IsFortified || settlement.Tier < SettlementTier.Town) return;
        if (world.Features.Nomads?.Moving(settlement.Id) is not null) return;

        // Walls are public works, which makes them the crown's decision rather than the people's
        // temperament: a realm that has lately been sacked builds them, and a peaceable king of a
        // martial people does not.
        double chance = FortificationChance * (0.4 + world.ValuesFor(civilization).Aggression);
        if (rng.Chance(chance)) Fortify(world, settlement, year);
    }

    /// <summary>Puts walls around a town, by whoever can be had to raise them.</summary>
    internal static void Fortify(WorldState world, Settlement settlement, int year)
    {
        settlement.IsFortified = true;

        world.Chronicle.Record(
            year,
            EventKind.SettlementFortified,
            settlement.Id,
            obj: settlement.CivilizationId,
            location: settlement.RegionId,
            extra: WorkingLives.Lead(world, EventKind.SettlementFortified, settlement, null, year, WorkingLives.Defence));

        // Who raised them (#257). The walls do not wait on a mason — that is out of scope until
        // fortification has a cost — but where one can be had, he is named; a city's walls send
        // for a master from outside as well.
        Masons.Raise(
            world, settlement, Masons.Work.Walls, settlement.Id,
            major: settlement.Tier >= SettlementTier.City, year);
    }

    /// <summary>
    /// Takes the recorded people out of a town that no longer exists.
    /// </summary>
    /// <remarks>
    /// <see cref="Disperse"/> has always sent the unnamed population somewhere; the named people
    /// were left standing in the ruin, and <c>WorldState.ResidenceOf</c> then answered "at the
    /// capital" for them without anything being written down. They go where their neighbours went
    /// if that refuge is their realm's, and to their own capital otherwise — which is the same
    /// answer the resolver was already giving, now as a fact rather than a guess.
    /// </remarks>
    private static void Evacuate(
        WorldState world, Settlement settlement, Settlement? refuge, int year)
    {
        foreach (Figure figure in Residents(world, settlement))
        {
            EntityId to = refuge is not null && refuge.CivilizationId == figure.CivilizationId
                ? refuge.Id
                : world.Civilizations.Contains(figure.CivilizationId)
                    ? world.Civilizations[figure.CivilizationId].CapitalId
                    : EntityId.None;

            // With household. This loop already walks every living resident of the settlement
            // being abandoned, so a spouse or child would be settled here anyway on their own
            // turn through it — but not necessarily to the same refuge, since two residents of a
            // border town can belong to different realms and this method resolves "to" from each
            // figure's own civilization. Passing the household explicitly keeps a family together
            // at whichever refuge the household head goes to, instead of letting the loop order
            // and each member's own realm scatter them across two towns that happen to both be
            // taking in refugees.
            Houses.Settle(world, figure, to, ResidenceReason.Flight, year, withHousehold: true);
        }
    }

    private static List<Figure> Residents(WorldState world, Settlement settlement)
    {
        var residents = new List<Figure>();
        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive) continue;
            if (figure.ResidenceSettlementId != settlement.Id) continue;

            residents.Add(figure);
        }

        return residents;
    }

    internal static void Abandon(WorldState world, Settlement settlement, int year, string cause)
    {
        settlement.AbandonedYear = year;

        Region region = world.Regions[settlement.RegionId];
        bool released = region.Owner == settlement.CivilizationId;

        if (released)
        {
            region.Owner = EntityId.None;
            world.Civilizations[settlement.CivilizationId].TerritoryRegionIds.Remove(region.Id);
        }

        Settlement? refuge;
        int resettled;
        Exodus? exodus = null;
        if (Refugees.Choose(world, settlement))
        {
            exodus = Refugees.Flee(world, settlement, year);
            refuge = exodus.Arrivals.Count > 0 ? world.Settlements[exodus.Arrivals[0].TownId] : null;
            resettled = exodus.Stayed + exodus.Crossed;
            Refugees.Evacuate(world, settlement, exodus, Residents(world, settlement), year);
        }
        else
        {
            refuge = Disperse(world, settlement, out resettled);
            Evacuate(world, settlement, refuge, year);
        }

        DetMap<string, string> data = Chronicle.Data(
            ("years", Chronicle.Years(year - settlement.FoundedYear)),
            ("cause", cause),
            ("peakPopulation", settlement.PeakPopulation.ToString(CultureInfo.InvariantCulture)));

        // Both keys or neither: the narration template drops its segment if either is missing, and
        // a settlement with nowhere in reach to go to genuinely has no refuge to name.
        if (refuge is not null)
        {
            data["resettled"] = resettled.ToString(CultureInfo.InvariantCulture);
            data["refuge"] = refuge.Name;
        }

        world.Chronicle.Record(
            year,
            EventKind.SettlementAbandoned,
            settlement.Id,
            obj: settlement.CivilizationId,
            location: settlement.RegionId,
            data: data);
        if (exodus is not null) Refugees.Tell(world, exodus);

        // The claim leaves with the people. Recorded rather than left implicit because a border
        // that recedes is a border change like any other, and the map replays these.
        if (released)
        {
            world.Chronicle.Record(
                year, EventKind.RegionReleased, region.Id, obj: settlement.CivilizationId);
        }

        // Its library or university closes first, and the line about it names the books left there.
        // They are gone from the shelves before anything below goes through what is left.
        if (HousesOfLetters.At(world, settlement.Id) is { } house)
        {
            Shelves.Abandon(world, house, year, "abandoned with the town");
        }

        // Whatever the place was keeping stays in it. An artifact does not walk out with the last
        // family to leave — that is precisely what makes a ruin worth digging up later.
        Treasures.LoseAll(world, settlement, year, "abandoned with the town", LossFate.LeftBehind);

        // And what it was reading. A copy does not walk out with the last family either, and a
        // town nobody lives in keeps no library: no draw here, and none of the sack's odds.
        Tomes.LoseCopies(world, settlement, year, "abandoned with the town", LossFate.LeftBehind);

        // A faith loses a congregation. Left to the religion system to pronounce dead, which it
        // does when the last one goes.
        if (!settlement.ReligionId.IsNone && world.Religions.Contains(settlement.ReligionId))
        {
            world.Religions[settlement.ReligionId].Lose(settlement.Id);
        }
    }

    /// <summary>
    /// Moves the survivors to the nearest settlements still standing, and names the principal one.
    /// </summary>
    /// <remarks>
    /// <para><b>The dying has already happened.</b> Population, plague, disaster and war take their
    /// toll years before this point — that toll is why the place is at 45% of its peak and has been
    /// depressed for decades. Whoever is still here at the end is a survivor, and survivors walk.
    /// Leaving them on the dead settlement deleted them from the world a second time: measured over
    /// a thousand years, that silently discarded between 4% and 25% of a world's living population,
    /// including cities that still held six thousand people the year they were given up.</para>
    ///
    /// <para><b>Shares go by the size of the receiving place</b>, not by rank or distance alone. A
    /// gravity model in miniature, and it is what stops a hamlet of fifty from absorbing a city and
    /// becoming one overnight — it takes a proportionally tiny share and the large neighbour takes
    /// the rest.</para>
    ///
    /// <para><b>Arrivals may exceed the receiver's carrying capacity, deliberately.</b> That is what
    /// a refugee influx is, and the logistic decline sheds the excess over the following years —
    /// which can push the receiver into its own depression and, occasionally, finish it too. A
    /// regional collapse spreading to the places that took its people in is the correct behaviour,
    /// not a bug to be capped away.</para>
    ///
    /// <para>Own realm first, and only a neighbouring realm's settlements when nothing of the
    /// people's own is within reach. Note that the faith does not travel with them: whether the
    /// arrivals convert their hosts is <see cref="ReligionSystem"/>'s question, and it already reads
    /// the map this leaves behind.</para>
    /// </remarks>
    private static Settlement? Disperse(WorldState world, Settlement leaving, out int resettled)
    {
        resettled = 0;

        if (leaving.Population <= 0) return null;

        List<Settlement> refuges = Refuges(world, leaving);
        if (refuges.Count == 0) return null;

        int arriving = (int)(leaving.Population * ArrivingShare);
        if (arriving <= 0) return null;

        long capacity = 0;
        foreach (Settlement refuge in refuges) capacity += refuge.Population;
        if (capacity <= 0) return null;

        for (int i = 0; i < refuges.Count; i++)
        {
            // The last share is the remainder, so integer division cannot lose or invent people.
            int share = i == refuges.Count - 1
                ? arriving - resettled
                : (int)(arriving * (long)refuges[i].Population / capacity);

            refuges[i].Population += share;
            resettled += share;
        }

        return refuges[0];
    }

    /// <summary>
    /// The settlements within reach that could take these people in, nearest first.
    /// </summary>
    /// <remarks>
    /// Walked in entity-table order and sorted on distance with an id tiebreak, because
    /// <see cref="List{T}.Sort"/> is unstable and two settlements equidistant from a third is not a
    /// rare case on a grid. Distance goes through <see cref="WorldState.Distance"/>, so people take
    /// the short way across the seam on a periodic world.
    /// </remarks>
    private static List<Settlement> Refuges(WorldState world, Settlement leaving)
    {
        var own = new List<Settlement>();
        var neighbours = new List<Settlement>();

        foreach (Settlement candidate in world.Settlements)
        {
            if (!candidate.IsActive || candidate.Id == leaving.Id) continue;

            double distance = world.Distance(leaving.X, leaving.Z, candidate.X, candidate.Z);
            if (distance > RefugeRange) continue;

            if (candidate.CivilizationId == leaving.CivilizationId) own.Add(candidate);
            else neighbours.Add(candidate);
        }

        List<Settlement> chosen = own.Count > 0 ? own : neighbours;

        chosen.Sort((a, b) =>
        {
            double da = world.Distance(leaving.X, leaving.Z, a.X, a.Z);
            double db = world.Distance(leaving.X, leaving.Z, b.X, b.Z);

            int byDistance = da.CompareTo(db);
            return byDistance != 0 ? byDistance : a.Id.CompareTo(b.Id);
        });

        if (chosen.Count > RefugeCount) chosen.RemoveRange(RefugeCount, chosen.Count - RefugeCount);

        return chosen;
    }

}
