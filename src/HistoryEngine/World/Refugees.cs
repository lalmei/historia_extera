using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Where people go when their town is given up, and why (#426).</summary>
/// <remarks>
/// <para>Four ways out: another town of their realm, a town of another realm, the wild, or death on the road. What
/// they flee decides the shares, and then how far the towns are, how large, and what ties there are to them.</para>
///
/// <para>Only with <see cref="WorldFeatures.Refugees"/>. Without it the survivors go to the nearest towns of
/// their own realm, and those who do not arrive leave the count
/// (<see cref="Systems.SettlementLifecycleSystem"/>). A town of a people an author wrote keeps that rule, and
/// such a realm turns nobody away.</para>
///
/// <para>Costs no terrain samples: it reads region statistics and the chronicle.</para>
/// </remarks>
internal static class Refugees
{
    /// <summary>How far a family walks with what it can carry. The same as without the feature.</summary>
    private const double Range = 1200.0;

    /// <summary>How many towns one people splits between.</summary>
    private const int TownsReached = 4;

    /// <summary>How long a calamity stays the thing people are fleeing. A town dies years after what killed it.</summary>
    private const int Remembered = 25;

    /// <summary>The fewest people a line in the chronicle or a group in the wild is about.</summary>
    private const int WorthTelling = 10;

    /// <summary>What another realm is worth beside one's own, before any reason or tie.</summary>
    private const double Abroad = 0.25;

    private sealed record Haven(Settlement Town, Civilization Realm, bool Own, double Distance, double Weight);

    /// <summary>Whether this town's people choose. False without the feature, and for a people an author wrote.</summary>
    public static bool Choose(WorldState world, Settlement town) =>
        world.Config.Features.HasFlag(WorldFeatures.Refugees)
        && world.Civilizations.Contains(town.CivilizationId)
        && !Folklore.Written(world, town);

    /// <summary>Sends the people of a town that was just given up on their way, and keeps the account of it.</summary>
    public static Exodus Flee(WorldState world, Settlement town, int year)
    {
        IRng rng = world.Root.Fork("refugees", town.Id.ToDiscriminator());
        Civilization realm = world.Civilizations[town.CivilizationId];
        (FlightReason reason, EntityId from) = ReasonFor(world, town, realm, year);
        int people = Math.Max(0, town.Population);
        var exodus = new Exodus(town.Id, realm.Id, year, reason, people);
        RefugeeState state = world.Features.Refugees ??= new RefugeeState();
        state.Exoduses.Add(exodus);

        List<Haven> havens = Havens(world, town, realm, reason, from, year, out bool hadHome);
        exodus.HadHome = hadHome;
        double turnedAway = TurnAway(world, town, realm, people, havens, exodus, rng.Fork("welcome"));
        if (people == 0) return exodus;

        bool nowhere = havens.Count == 0;
        double walk = nowhere ? 1.0 : havens.Sum(haven => haven.Distance * haven.Weight)
            / havens.Sum(haven => haven.Weight) / Range;
        double luck = rng.Fork("road").NextDouble(0.8, 1.2);
        exodus.Died = (int)(people * DetMath.Clamp01(DeathOnTheRoad(reason, walk, nowhere) * luck));

        double wild = nowhere ? 1.0 : DetMath.Clamp01((DrawnToTheWild(reason) + (turnedAway * 0.4)) * luck);
        int gone = nowhere ? people - exodus.Died : Math.Min((int)(people * wild), people - exodus.Died);
        if (gone < WorthTelling)
        {
            // Too few to live on their own. With no town to go to, that is the end of them.
            if (nowhere) exodus.Died = people;
            gone = 0;
        }

        exodus.Wild = gone;
        if (gone > 0) state.Groups.Add(Camp(world, town, year, gone, state.Groups.Count));

        Settle(world, havens, people - exodus.Died - gone, exodus);
        return exodus;
    }

    /// <summary>The lines after the one that says the town was given up.</summary>
    public static void Tell(WorldState world, Exodus exodus)
    {
        Settlement town = world.Settlements[exodus.TownId];
        foreach (EntityId refusing in exodus.Refusals)
        {
            world.Chronicle.Record(
                exodus.Year, EventKind.RefugeesRefused, town.Id, obj: refusing, location: town.RegionId);
        }

        foreach (IGrouping<EntityId, Arrival> taken in exodus.Arrivals
            .Where(arrival => arrival.RealmId != exodus.RealmId)
            .GroupBy(arrival => arrival.RealmId))
        {
            int people = taken.Sum(arrival => arrival.People);
            if (people < WorthTelling) continue;

            world.Chronicle.Record(
                exodus.Year,
                EventKind.RefugeesCrossed,
                town.Id,
                obj: taken.Key,
                location: taken.First().TownId,
                data: Chronicle.Data(
                    ("people", people.ToString(CultureInfo.InvariantCulture)),
                    ("why", exodus.HadHome ? WhyCrossed(exodus.Reason) : "no town of their own realm being near enough")));
        }

        if (exodus.Wild == 0) return;

        WildGroup group = world.Features.Refugees!.Groups.Last(one => one.TownId == town.Id);
        world.Chronicle.Record(
            exodus.Year,
            EventKind.RefugeesInTheWild,
            town.Id,
            location: group.RegionId,
            data: Chronicle.Data(("people", group.People.ToString(CultureInfo.InvariantCulture))));
    }

    /// <summary>
    /// Takes the named people out of the town by the same ways as their neighbours.
    /// </summary>
    /// <remarks>
    /// Two differences. Whoever serves the realm, or belongs to another one, goes where they would without the
    /// feature. And nobody the chronicle follows is sent to the wild, where it could not follow them: they go to
    /// one of the towns, and a town where they have family draws them more.
    /// </remarks>
    public static void Evacuate(WorldState world, Settlement town, Exodus exodus, IReadOnlyList<Figure> leaving, int year)
    {
        IRng rng = world.Root.Fork("refugees-named", town.Id.ToDiscriminator());
        double died = exodus.People == 0 ? 0.0 : exodus.Died / (double)exodus.People;
        Arrival home = exodus.Arrivals.Find(arrival => arrival.RealmId == exodus.RealmId);

        foreach (Figure figure in leaving)
        {
            // Gone with their household, or dead already.
            if (!figure.IsAlive || figure.ResidenceSettlementId != town.Id) continue;

            bool bound = figure.CivilizationId != exodus.RealmId || figure.Offices.Exists(office => office.ToYear is null);
            IRng fate = rng.Fork("figure", figure.Id.ToDiscriminator());
            if (!bound && fate.Chance(died))
            {
                Houses.Die(world, figure, year, DeathCause.Accident, "the hardships of the road");
                if (!figure.IsAlive) continue;
            }

            EntityId to = figure.CivilizationId == exodus.RealmId && home.People > 0 ? home.TownId
                : world.Civilizations.Contains(figure.CivilizationId) ? world.Civilizations[figure.CivilizationId].CapitalId
                : EntityId.None;
            if (!bound && exodus.Arrivals.Count > 0) to = Pick(world, figure, exodus.Arrivals, fate.Fork("town"));

            Houses.Settle(world, figure, to, ResidenceReason.Flight, year, withHousehold: true);
        }
    }

    private static EntityId Pick(WorldState world, Figure figure, List<Arrival> arrivals, IRng rng)
    {
        var family = figure.Parents().Concat(figure.ChildIds)
            .Where(world.Figures.Contains)
            .Select(id => world.Figures[id])
            .Where(one => one.IsAlive)
            .Select(one => one.ResidenceSettlementId)
            .ToList();
        double[] weights = arrivals
            .Select(arrival => arrival.People * (family.Contains(arrival.TownId) ? 4.0 : 1.0))
            .ToArray();

        double at = rng.NextDouble(0.0, weights.Sum());
        for (int i = 0; i < arrivals.Count; i++)
        {
            at -= weights[i];
            if (at < 0.0) return arrivals[i].TownId;
        }

        return arrivals[^1].TownId;
    }

    // -----------------------------------------------------------------------
    // Why they leave
    // -----------------------------------------------------------------------

    /// <summary>The last calamity the town still remembered, and who sent it when somebody did.</summary>
    private static (FlightReason Reason, EntityId From) ReasonFor(
        WorldState world, Settlement town, Civilization realm, int year)
    {
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        for (int i = events.Count - 1; i >= 0 && events[i].Year >= year - Remembered; i--)
        {
            HistoryEvent entry = events[i];
            if (entry.Subject != town.Id) continue;

            switch (entry.Kind)
            {
                // A town sacked by its own realm is not told apart: they flee whoever did it.
                case EventKind.SettlementSacked: return (FlightReason.Sack, entry.Object);
                case EventKind.SettlementFamine: return (FlightReason.Hunger, EntityId.None);
                case EventKind.PlagueBegan or EventKind.PlagueSpread: return (FlightReason.Plague, EntityId.None);
                case EventKind.DisasterStruck: return (FlightReason.Disaster, EntityId.None);
                case EventKind.RevoltBroke or EventKind.RevoltCrushed when entry.Object == realm.Id:
                    return (FlightReason.Revolt, realm.Id);
            }
        }

        bool strangers = !town.ReligionId.IsNone
            && !realm.StateReligionId.IsNone
            && town.ReligionId != realm.StateReligionId;
        return (strangers ? FlightReason.Faith : FlightReason.Decline, EntityId.None);
    }

    private static double DrawnToTheWild(FlightReason reason) => reason switch
    {
        FlightReason.Revolt => 0.28,
        FlightReason.Faith => 0.22,
        FlightReason.Sack => 0.20,
        FlightReason.Plague => 0.18,
        _ => 0.14,
    };

    private static double DeathOnTheRoad(FlightReason reason, double walk, bool nowhere) =>
        0.08 + (0.12 * walk) + (nowhere ? 0.10 : 0.0) + reason switch
        {
            FlightReason.Hunger or FlightReason.Plague => 0.06,
            FlightReason.Sack or FlightReason.Disaster => 0.03,
            _ => 0.0,
        };

    private static string WhyCrossed(FlightReason reason) => reason switch
    {
        FlightReason.Hunger => "looking for bread",
        FlightReason.Sack => "to be out of reach of those who had sacked it",
        FlightReason.Revolt => "having risen against their own realm",
        FlightReason.Faith => "their faith not being the one of their realm",
        FlightReason.Plague => "to get away from the sickness",
        FlightReason.Disaster => "having nothing left at home",
        _ => "to find a better living",
    };

    // -----------------------------------------------------------------------
    // Where they can go
    // -----------------------------------------------------------------------

    /// <summary>The towns they would make for, the most wanted first.</summary>
    private static List<Haven> Havens(
        WorldState world, Settlement town, Civilization realm, FlightReason reason, EntityId from, int year,
        out bool hadHome)
    {
        var havens = new List<Haven>();
        foreach (Settlement candidate in world.Settlements)
        {
            if (!candidate.IsActive || candidate.Population <= 0 || candidate.Id == town.Id) continue;
            if (!world.Civilizations.Contains(candidate.CivilizationId)) continue;

            double distance = world.Distance(town.X, town.Z, candidate.X, candidate.Z);
            if (distance > Range) continue;

            Civilization other = world.Civilizations[candidate.CivilizationId];
            bool own = other.Id == realm.Id;
            double near = 1.0 / (1.0 + (distance / 400.0 * (distance / 400.0)));
            double weight = candidate.Population * near * (own ? AtHome(reason) : Foreign(world, town, realm, candidate, other, reason));

            if (TradeRoutes.Between(world, town.Id, candidate.Id) is not null) weight *= 1.5;
            if (from == other.Id) weight *= 0.1;
            if (reason == FlightReason.Hunger)
            {
                weight *= DetMath.Lerp(0.3, 1.5, DetMath.Clamp01(world.HarvestIn(world.Regions[candidate.RegionId], year)));
            }

            havens.Add(new Haven(candidate, other, own, distance, weight));
        }

        hadHome = havens.Exists(haven => haven.Own);
        havens.Sort(ByWeight);
        if (havens.Count > TownsReached) havens.RemoveRange(TownsReached, havens.Count - TownsReached);
        return havens;
    }

    private static int ByWeight(Haven a, Haven b)
    {
        int byWeight = b.Weight.CompareTo(a.Weight);
        return byWeight != 0 ? byWeight : a.Town.Id.CompareTo(b.Town.Id);
    }

    /// <summary>What their own realm is worth to them, given what they flee.</summary>
    private static double AtHome(FlightReason reason) => reason switch
    {
        FlightReason.Faith => 0.5,
        FlightReason.Hunger => 0.8,
        _ => 1.0,
    };

    private static double Foreign(
        WorldState world, Settlement town, Civilization realm, Settlement candidate, Civilization other, FlightReason reason)
    {
        double worth = Abroad * DetMath.Lerp(0.4, 1.6, (Diplomacy.Relation(realm, other) + 1.0) / 2.0);

        // An enemy is not closed to them. It is only a harder thing to choose.
        if (Diplomacy.AtWar(world, realm.Id, other.Id)) worth *= reason == FlightReason.Hunger ? 0.7 : 0.4;
        if (other.CultureId == realm.CultureId) worth *= 1.5;
        if (!town.ReligionId.IsNone && candidate.ReligionId == town.ReligionId) worth *= 1.4;
        return worth * reason switch
        {
            FlightReason.Hunger => 1.5,
            FlightReason.Revolt => 2.5,
            FlightReason.Faith => other.StateReligionId == town.ReligionId ? 4.0 : 1.0,
            _ => 1.0,
        };
    }

    /// <summary>Asks each foreign realm, drops those that refuse, and says what share of the people that was.</summary>
    private static double TurnAway(
        WorldState world, Settlement town, Civilization realm, int people, List<Haven> havens, Exodus exodus, IRng rng)
    {
        double all = havens.Sum(haven => haven.Weight);
        foreach (Civilization other in havens
            .Where(haven => !haven.Own)
            .Select(haven => haven.Realm)
            .DistinctBy(one => one.Id)
            .OrderBy(one => one.Id)
            .ToList())
        {
            if (people < WorthTelling || Folklore.IsWritten(world, other.Id)) continue;

            int hosts = havens.Where(haven => haven.Realm.Id == other.Id).Sum(haven => haven.Town.Population);
            double refusal = 0.12 - (0.35 * Diplomacy.Relation(other, realm))
                + (0.25 * DetMath.Clamp01(people / (double)hosts));
            if (!town.ReligionId.IsNone && !other.StateReligionId.IsNone && other.StateReligionId != town.ReligionId) refusal += 0.08;
            if (Diplomacy.AtWar(world, realm.Id, other.Id)) refusal += 0.15;
            if (rng.Fork("realm", other.Id.ToDiscriminator()).Chance(DetMath.Clamp(refusal, 0.02, 0.9))) exodus.Refusals.Add(other.Id);
        }

        havens.RemoveAll(haven => exodus.Refusals.Contains(haven.Realm.Id));
        return all <= 0.0 ? 0.0 : 1.0 - (havens.Sum(haven => haven.Weight) / all);
    }

    private static void Settle(WorldState world, List<Haven> havens, int arriving, Exodus exodus)
    {
        if (havens.Count == 0) return;

        double all = havens.Sum(haven => haven.Weight);
        int left = arriving;
        for (int i = havens.Count - 1; i >= 0; i--)
        {
            // The first is the most wanted and takes the remainder, so nobody is lost or invented.
            int share = i == 0 ? left : (int)(arriving * (havens[i].Weight / all));
            left -= share;
            if (share == 0) continue;

            Settlement town = havens[i].Town;
            town.Population += share;
            exodus.Arrivals.Insert(0, new Arrival(town.Id, town.CivilizationId, share));
            if (havens[i].Own) exodus.Stayed += share;
            else exodus.Crossed += share;
        }
    }

    /// <summary>The nearest country nobody owns or lives in. With none, they stay about their own ruin.</summary>
    private static WildGroup Camp(WorldState world, Settlement town, int year, int people, int number)
    {
        var settled = new HashSet<EntityId>(world.Settlements.Where(one => one.IsActive).Select(one => one.RegionId));
        Region? camp = null;
        double nearest = Range;
        foreach (Region region in world.Regions)
        {
            if (!region.IsLand || !world.IsOpen(region) || region.Habitability <= 0.1) continue;
            if (region.Id == town.RegionId || settled.Contains(region.Id)) continue;

            double distance = world.Distance(town.X, town.Z, region.CenterX, region.CenterZ);
            if (distance >= nearest) continue;

            camp = region;
            nearest = distance;
        }

        return camp is null
            ? new WildGroup(number, town.Id, year, town.RegionId, town.X, town.Z, people)
            : new WildGroup(number, town.Id, year, camp.Id, camp.CenterX, camp.CenterZ, people);
    }
}
