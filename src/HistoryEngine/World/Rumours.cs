using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>One people's own telling of something that happened.</summary>
/// <param name="About">The event in the chronicle.</param>
/// <param name="TellerId">The realm where it is told so.</param>
/// <param name="HeardYear">When the news came there.</param>
public sealed record Rumour(
    int About, EventKind Kind, EntityId TellerId, int HeardYear, EntityId Object, EntityId Location,
    IReadOnlyList<EntityId>? Extra, DetMap<string, string>? Data);

/// <summary>
/// How each people tells an event, and how the telling strays.
/// </summary>
/// <remarks>
/// <para>The chronicle knows what happened. The people of the world only know what they were told, and it was told
/// by somebody: numbers grow with the road, a rival is blamed for what nobody did, the loser of a war says
/// that it won, whoever sacked a town would rather not speak of it, and two places far away become one.</para>
///
/// <para>Read off the finished history for the export. The world never sees any of it.</para>
/// </remarks>
internal static class Rumours
{
    /// <summary>Most events that are told of, whatever the length of the history.</summary>
    private const int Limit = 240;

    private const int TellersPerEvent = 3;

    internal static List<Rumour> Of(WorldState world)
    {
        var chosen = new List<HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (Worth(world, entry)) chosen.Add(entry);
        }

        // Spread over the whole history rather than its first or its loudest century.
        var told = new List<Rumour>();
        double step = Math.Max(1.0, chosen.Count / (double)Limit);
        for (double at = 0.0; (int)at < chosen.Count; at += step) Tell(world, chosen[(int)at], told);
        return told;
    }

    private static bool Worth(WorldState world, HistoryEvent entry) => entry.Kind switch
    {
        EventKind.SettlementSacked => Lost(entry) >= 40,
        EventKind.DisasterStruck => Lost(entry) >= 60,
        EventKind.PlagueBegan => Lost(entry) >= 60,
        EventKind.WarEnded => world.Wars.Contains(entry.Subject) && world.Wars[entry.Subject].BattleIds.Count > 0,
        EventKind.TownBurned => true,
        EventKind.CivilizationFell => true,
        _ => false,
    };

    private static int Lost(HistoryEvent entry) =>
        int.TryParse(entry.DataValue("lost"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int lost) ? lost : 0;

    private static void Tell(WorldState world, HistoryEvent entry, List<Rumour> told)
    {
        Settlement? town = entry.Subject.Kind == EntityKind.Settlement ? world.Settlements[entry.Subject] : null;
        War? war = entry.Kind == EventKind.WarEnded ? world.Wars[entry.Subject] : null;
        Settlement? centre = town ?? SeatOf(world, war?.DefenderId ?? entry.Subject);
        if (centre is null) return;

        IRng rng = world.Root.Fork("rumours", entry.Year).Fork(entry.Kind.ToString(), entry.Subject.ToDiscriminator());

        // Those who had a hand in it first, then whoever lives nearest.
        var tellers = new List<Civilization>();
        if (war is not null)
        {
            Add(war.DefenderId);
            Add(war.AggressorId);
        }
        else if (entry.Kind == EventKind.SettlementSacked && entry.Object.Kind == EntityKind.Civilization) Add(entry.Object);

        var near = new List<(double Distance, Civilization Realm)>();
        foreach (Civilization realm in world.Civilizations)
        {
            if (tellers.Contains(realm) || !Stands(realm) || SeatOf(world, realm.Id) is not { } seat) continue;
            near.Add((world.DistanceSquared(centre.X, centre.Z, seat.X, seat.Z), realm));
        }

        near.Sort((one, other) => one.Distance.CompareTo(other.Distance) is var order and not 0
            ? order
            : one.Realm.Id.CompareTo(other.Realm.Id));
        foreach ((_, Civilization realm) in near)
        {
            if (tellers.Count >= TellersPerEvent) break;
            tellers.Add(realm);
        }

        foreach (Civilization teller in tellers)
        {
            if (SeatOf(world, teller.Id) is not { } seat) continue;

            double far = DetMath.Clamp01(world.Distance(centre.X, centre.Z, seat.X, seat.Z) / 3000.0);
            int heard = Math.Min(world.EndYear, entry.Year + (int)(far * 3.0) + (rng.Chance(far) ? 1 : 0));
            Rumour? version = Version(world, entry, town, war, teller, far, heard, rng.Fork("teller", teller.Id.ToDiscriminator()));
            if (version is not null) told.Add(version);
        }

        void Add(EntityId id)
        {
            if (world.Civilizations.Contains(id) && Stands(world.Civilizations[id])) tellers.Add(world.Civilizations[id]);
        }

        bool Stands(Civilization realm) =>
            realm.FoundedYear <= entry.Year && (realm.EndedYear is not int ended || ended > entry.Year);
    }

    private static Settlement? SeatOf(WorldState world, EntityId realm)
    {
        if (realm.Kind != EntityKind.Civilization || !world.Civilizations.Contains(realm)) return null;
        EntityId seat = world.Civilizations[realm].CapitalId;
        if (!seat.IsNone && world.Settlements.Contains(seat)) return world.Settlements[seat];
        foreach (EntityId id in world.Civilizations[realm].SettlementIds) return world.Settlements[id];
        return null;
    }

    private static Rumour? Version(
        WorldState world, HistoryEvent entry, Settlement? town, War? war, Civilization teller, double far, int heard, IRng rng)
    {
        Rumour Told(
            EventKind kind, EntityId obj = default, EntityId location = default,
            IReadOnlyList<EntityId>? extra = null, DetMap<string, string>? data = null) =>
            new(entry.Id, kind, teller.Id, heard, obj, location, extra, data);

        if (war is not null)
        {
            // Only those who fought it care who won. The one who lost remembers it otherwise.
            if (!war.Involves(teller.Id)) return null;
            bool attacker = war.IsAttacker(teller.Id);
            bool lost = attacker ? war.Outcome == WarOutcome.DefenderVictory : war.Outcome == WarOutcome.AggressorVictory;
            if (!lost) return null;
            EntityId enemy = attacker ? war.DefenderId : war.AggressorId;
            return Told(rng.Chance(0.6) ? EventKind.RumourWon : EventKind.RumourBetrayed, enemy, war.Id);
        }

        if (town is null)
        {
            return entry.Subject != teller.Id && entry.Subject.Kind == EntityKind.Civilization && rng.Chance(0.6)
                ? Told(EventKind.RumourSurvivors, entry.Subject)
                : null;
        }

        if (entry.Kind == EventKind.SettlementSacked && entry.Object == teller.Id)
        {
            return Told(EventKind.RumourDenied, location: town.Id);
        }

        double roll = rng.NextDouble();
        int lostPeople = Lost(entry);
        if (roll < 0.40 && lostPeople > 0)
        {
            int grown = (int)(lostPeople * (1.5 + (far * 6.0) + rng.NextDouble(0.0, 2.0)));
            int round = grown >= 2000 ? 1000 : grown >= 200 ? 100 : 10;
            return Told(EventKind.RumourGrown, location: town.Id, data: Chronicle.Data(
                ("said", (grown / round * round).ToString(CultureInfo.InvariantCulture)),
                ("true", lostPeople.ToString(CultureInfo.InvariantCulture))));
        }

        // Nobody sacks a town by accident, so only what no one did needs somebody to blame.
        if (roll < 0.65 && entry.Kind != EventKind.SettlementSacked)
        {
            Civilization? foe = Disliked(world, teller, town.CivilizationId, entry.Year);
            if (foe is not null) return Told(EventKind.RumourBlamed, foe.Id, town.Id);
        }

        if (roll < 0.80 && !teller.StateReligionId.IsNone && teller.StateReligionId != town.ReligionId)
        {
            return Told(EventKind.RumourPunished, location: town.Id, extra: new[] { teller.StateReligionId });
        }

        if (far > 0.35 && Mistaken(world, town, entry.Year, rng) is { } other)
        {
            return Told(EventKind.RumourMisplaced, other.Id, town.Id);
        }

        return null;
    }

    /// <summary>The realm this one thinks worst of, when it dislikes any.</summary>
    internal static Civilization? Disliked(WorldState world, Civilization teller, EntityId victim, int year)
    {
        Civilization? worst = null;
        double least = -0.05;
        foreach (Civilization other in world.Civilizations)
        {
            if (other.Id == teller.Id || other.Id == victim || other.FoundedYear > year) continue;
            if (other.EndedYear is int ended && ended <= year) continue;
            double opinion = Diplomacy.Relation(teller, other);
            if (opinion >= least) continue;
            least = opinion;
            worst = other;
        }

        return worst;
    }

    /// <summary>A better known town nearby, which far-off people take for the one it happened to.</summary>
    private static Settlement? Mistaken(WorldState world, Settlement town, int year, IRng rng)
    {
        var known = new List<Settlement>();
        foreach (Settlement other in world.Settlements)
        {
            if (other.Id == town.Id || other.FoundedYear > year || other.PeakPopulation <= town.PeakPopulation) continue;
            if (other.AbandonedYear is int gone && gone < year) continue;
            if (world.Distance(town.X, town.Z, other.X, other.Z) < 1200.0) known.Add(other);
        }

        return known.Count == 0 ? null : known[rng.NextInt(known.Count)];
    }
}
