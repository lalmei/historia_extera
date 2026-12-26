using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>What a legend is about. Explicit values: part of the export.</summary>
public enum FolktaleKind
{
    Person = 0,

    /// <summary>A town that was left, empty now or under a later one.</summary>
    Ruin = 1,

    /// <summary>A flood, a fire, a plague: a bad year that a town came through.</summary>
    Disaster = 2,

    /// <summary>Whatever took somebody who never arrived.</summary>
    Beast = 3,
    LostThing = 4,

    /// <summary>Where a people says it comes from.</summary>
    Origin = 5,
}

/// <summary>A legend as one town tells it.</summary>
/// <param name="Reason">Why it happened, or what the person wanted.</param>
/// <param name="Marvel">The part nobody can show.</param>
/// <param name="Custom">What people do because of it.</param>
/// <param name="FoeId">The realm that is blamed, when the reason blames one.</param>
/// <param name="Said">How many died, as they tell it, or zero where no number is told.</param>
/// <param name="BookId">The book it is written in, or none for what is only told.</param>
public sealed record FolktaleTelling(
    EntityId TellerId, int Year, string Reason, string Marvel, string Custom, EntityId FoeId, int Said, EntityId BookId);

/// <summary>One legend, the fact under it, and everybody known to have told it.</summary>
/// <param name="Fact">Which kind of fact it grew from. With the kind it names the first sentence.</param>
/// <param name="WhoId">Somebody named in it who is not its subject, or the town that stands on a ruin.</param>
/// <param name="Events">What the chronicle says of it.</param>
public sealed record Folktale(
    FolktaleKind Kind, string Fact, EntityId SubjectId, EntityId PlaceId, EntityId WhoId, int AboutYear, string? Beast,
    IReadOnlyList<int> Events, IReadOnlyList<FolktaleTelling> Tellings);

/// <summary>
/// The legends of a world: what is still told long after somebody saw it, and how it changes from town to town.
/// </summary>
/// <remarks>
/// <para><b>A fact first.</b> Every legend starts from something in the chronicle, and says which. The ghosts, the
/// curses and the beasts are in the mouths of those who tell it. The world never confirms one.</para>
///
/// <para><b>It travels.</b> The first to tell it live near. Two or three generations later another town has it
/// from them, with another reason or another marvel, and more dead.</para>
///
/// <para><b>What an author wrote is left alone</b> unless <see cref="WorldFeatures.FreeLegends"/> is on: no legend is about
/// the people, the towns or the things of a written people, none blames them, and none is put in their mouths.</para>
///
/// <para>Read off the finished history for the export. The words are in the viewer's language files, by the names
/// used here.</para>
/// </remarks>
internal static class Folklore
{
    /// <summary>Years after which nobody who saw it is left to say otherwise.</summary>
    private const int LivingMemory = 50;

    private const int MostTellings = 4;

    /// <summary>Most legends of each kind, in the order of <see cref="FolktaleKind"/>.</summary>
    private static readonly int[] Most = { 36, 30, 24, 16, 20, 16 };

    /// <summary>Reasons that fit any people. The others need a people that minds such things.</summary>
    private static readonly string[] AnyReason = { "Stranger", "Graves", "Nobody", "Proud" };

    /// <summary>By <see cref="FolktaleKind"/>. A ruin and a disaster share theirs.</summary>
    internal static readonly string[][] Reasons =
    {
        new[] { "Rich", "Name", "Alone", "Know", "Love", "Debt", "Bargain", "Home" },
        AnyReason,
        AnyReason,
        new[] { "Young", "Woods", "Oath", "Man", "Older" },
        new[] { "Stolen", "Unworthy", "Hidden", "Price", "Asked" },
        new[] { "Sea", "Hunger", "Brothers", "Star", "Beast", "Flight" },
    };

    /// <summary>Reasons of a ruin or a disaster that only some peoples give.</summary>
    internal static readonly string[] OwnReasons = { "Rites", "Bread", "Oath", "Book", "Foe" };

    internal static readonly string[][] Marvels =
    {
        new[] { "Hill", "Twice", "Shadow", "Iron", "Horse", "Drowned", "Walked", "Voice", "Birds" },
        new[] { "Counting", "Lamps", "Dogs", "Gatekeeper", "Nests", "Table", "Names", "Bells" },
        new[] { "Before", "Child", "Animals", "Spared", "Again", "Silence", "Rider" },
        new[] { "Speaks", "Print", "Old", "White", "Follows", "Dead" },
        new[] { "Dreams", "Warm", "Returns", "Weeps", "Heavy", "Weather" },
        new[] { "Stone", "Fire", "Language", "Guest", "Tree" },
    };

    internal static readonly string[][] Customs =
    {
        new[] { "Cup", "Firstborn", "Swear", "Game", "Door", "Stone", "Song" },
        new[] { "Sleep", "Bread", "Name", "Coat", "Stones", "Children" },
        new[] { "Night", "Water", "Knock", "Fast", "Seat", "Ash" },
        new[] { "Portion", "Whistle", "Back", "Bell", "Skin" },
        new[] { "False", "Seekers", "Oath", "Empty", "Speak" },
        new[] { "Step", "Marriage", "Feast", "Stranger", "Grave" },
    };

    /// <summary>For a ruin that a later town stands on, in place of the lines about an empty place.</summary>
    internal static readonly string[] UnderMarvels = { "UnderSteps", "UnderKnock", "UnderWell", "UnderSmoke", "UnderFog", "UnderDoor" };

    internal static readonly string[] UnderCustoms = { "UnderCrust", "UnderDig", "UnderGreet", "UnderKey", "UnderToast" };

    /// <summary>What is said to live in each country.</summary>
    internal static string BeastOf(Region region) => region.Biome switch
    {
        Biome.Glacier or Biome.Tundra => "WhiteBear",
        Biome.Taiga => "Wolf",
        Biome.TemperateForest => "Boar",
        Biome.Grassland or Biome.Steppe => "Hound",
        Biome.Desert => "Serpent",
        Biome.Savanna => "Cat",
        Biome.TropicalForest => "Ape",
        Biome.Wetland => "Eel",
        Biome.Alpine => "Goat",
        _ => "Wolf",
    };

    private sealed record Seed(
        FolktaleKind Kind, string Fact, EntityId SubjectId, Settlement Place, EntityId WhoId, int Year, string? Beast, int Lost,
        IReadOnlyList<int> Events, Artifact? Book = null);

    internal static List<Folktale> Of(WorldState world)
    {
        var seeds = new List<Seed>[Most.Length];
        for (int i = 0; i < seeds.Length; i++) seeds[i] = new List<Seed>();
        Gather(world, seeds);

        // The least told line first, so that two hundred legends do not share one ghost.
        var used = new DetMap<string, int>(StringComparer.Ordinal);
        var tales = new List<Folktale>();
        for (int kind = 0; kind < seeds.Length; kind++)
        {
            int left = Most[kind];
            foreach (Seed seed in Spread(seeds[kind], left))
            {
                if (Tell(world, seed, used) is { } tale) tales.Add(tale);
            }
        }

        return tales;
    }

    /// <summary>Those written in a book first, then a choice spread over the whole history.</summary>
    private static IEnumerable<Seed> Spread(List<Seed> seeds, int most)
    {
        List<Seed> written = seeds.Where(seed => seed.Book is not null).ToList();
        List<Seed> told = seeds.Where(seed => seed.Book is null).ToList();
        int room = Math.Max(0, most - written.Count);
        double step = Math.Max(1.0, told.Count / (double)Math.Max(1, room));
        for (int i = 0; i < room && (int)(i * step) < told.Count; i++) written.Add(told[(int)(i * step)]);
        return written.OrderBy(seed => seed.Year).ThenBy(seed => seed.SubjectId);
    }

    // -----------------------------------------------------------------------
    // What there is to tell of
    // -----------------------------------------------------------------------

    private static void Gather(WorldState world, List<Seed>[] seeds)
    {
        int last = world.EndYear - LivingMemory;
        var deaths = new DetMap<EntityId, int>();
        var names = new DetMap<EntityId, int>();
        var ends = new DetMap<EntityId, int>();
        var lost = new DetMap<EntityId, int>();
        var blows = new DetMap<EntityId, (int Year, string Why)>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Subject.Kind == EntityKind.Settlement && Blow(world, entry) is { } blow) blows[entry.Subject] = (entry.Year, blow);
            switch (entry.Kind)
            {
                case EventKind.FigureDied: deaths[entry.Subject] = entry.Id; break;
                case EventKind.EpithetEarned: names[entry.Subject] = entry.Id; break;
                case EventKind.SettlementAbandoned: ends[entry.Subject] = entry.Id; break;
                case EventKind.ArtifactLost or EventKind.ArtifactDestroyed or EventKind.ThingStolen: lost[entry.Subject] = entry.Id; break;
                case EventKind.CivilizationFounded when entry.Year <= last - LivingMemory
                    && world.Civilizations[entry.Subject] is { RulerIds.Count: > 0, SettlementIds.Count: > 0 } realm:
                    Add(FolktaleKind.Origin, "Founded", realm.Id, world.Settlements[realm.SettlementIds[0]], realm.RulerIds[0], entry, 0);
                    break;
                case EventKind.JourneyWaylaid when entry.Year <= last && world.Settlements.Contains(entry.Location)
                    && world.Figures[entry.Subject] is { DeathCause: DeathCause.Accident } gone && gone.DeathYear == entry.Year:
                    Settlement to = world.Settlements[entry.Location];
                    Add(FolktaleKind.Beast, "NeverCame", to.RegionId, to, gone.Id, entry, 0);
                    break;
                default:
                    if (entry.Year > last || entry.Subject.Kind != EntityKind.Settlement || Calamity(entry) is not { } calamity) break;
                    int dead = Lost(entry);
                    if (dead >= 40 || calamity is "Fire" or "Murrain")
                    {
                        Add(FolktaleKind.Disaster, calamity, entry.Subject, world.Settlements[entry.Subject], EntityId.None, entry, dead);
                    }

                    break;
            }
        }

        foreach (Settlement town in world.Settlements)
        {
            if (town.AbandonedYear is not int end || end > last || town.EndedWithWorld || town.PeakPopulation < 200) continue;
            EntityId above = Above(world, town)?.Id ?? EntityId.None;
            seeds[(int)FolktaleKind.Ruin].Add(new Seed(
                FolktaleKind.Ruin, blows.TryGetValue(town.Id, out var blow) && blow.Year >= end - 60 ? blow.Why : "Decline", town.Id, town, above, end, null, 0,
                ends.TryGetValue(town.Id, out int id) ? new[] { id } : Array.Empty<int>()));
        }

        foreach (Artifact work in world.Artifacts)
        {
            if (work.LostYear is not int year || year > last || work.Provenance.Count == 0) continue;
            ArtifactHolding? kept = work.Provenance.LastOrDefault(one => !one.SettlementId.IsNone);
            if (kept is null) continue;
            seeds[(int)FolktaleKind.LostThing].Add(new Seed(
                FolktaleKind.LostThing, (work.Kind == ArtifactKind.Tome ? "Book" : string.Empty) + work.Fate, work.Id,
                world.Settlements[kept.SettlementId], EntityId.None, year, null, 0,
                lost.TryGetValue(work.Id, out int id) ? new[] { id } : Array.Empty<int>()));
        }

        // A legend somebody wrote down is told as well, and by the same town first.
        var books = new DetMap<EntityId, Artifact>();
        foreach (Artifact work in world.Artifacts)
        {
            if (work.TomeContents is { Kind: TomeContentKind.Legend } told && !books.ContainsKey(told.SubjectId)) books[told.SubjectId] = work;
        }

        foreach (Figure figure in world.Figures)
        {
            bool written = books.TryGetValue(figure.Id, out Artifact? book);
            if (figure.DeathYear is not int died || (!written && died > last)) continue;
            if (figure.AgeIn(died) < Succession.MajorityAge || FactOf(figure, written) is not { } fact) continue;
            EntityId home = !figure.ResidenceSettlementId.IsNone ? figure.ResidenceSettlementId : figure.BirthSettlementId;
            if (home.IsNone) continue;

            var about = new List<int>();
            if (names.TryGetValue(figure.Id, out int named)) about.Add(named);
            if (deaths.TryGetValue(figure.Id, out int death)) about.Add(death);
            seeds[(int)FolktaleKind.Person].Add(new Seed(
                FolktaleKind.Person, fact, figure.Id, world.Settlements[home], EntityId.None, died, null, 0, about, book));
        }

        foreach (List<Seed> list in seeds) list.RemoveAll(seed => Protected(world, seed));

        void Add(FolktaleKind kind, string fact, EntityId subject, Settlement place, EntityId who, HistoryEvent entry, int dead) =>
            seeds[(int)kind].Add(new Seed(
                kind, fact, subject, place, who, entry.Year,
                kind == FolktaleKind.Beast ? BeastOf(world.Regions[place.RegionId]) : null, dead, new[] { entry.Id }));
    }

    /// <summary>The first town built where an abandoned one had stood.</summary>
    private static Settlement? Above(WorldState world, Settlement old)
    {
        Settlement? first = null;
        foreach (Settlement town in world.Settlements)
        {
            if (town.Id == old.Id || town.X != old.X || town.Z != old.Z || town.FoundedYear < old.AbandonedYear) continue;
            if (first is null || town.FoundedYear < first.FoundedYear) first = town;
        }

        return first;
    }

    private static string? Calamity(HistoryEvent entry) => entry.Kind switch
    {
        EventKind.TownBurned => "Fire",
        EventKind.PlagueBegan => "Plague",
        EventKind.MurrainBegan => "Murrain",
        EventKind.DisasterStruck => entry.DataValue("kind") switch
        {
            "an earthquake" => "Earthquake",
            "an eruption" => "Eruption",
            "a great flood" => "Flood",
            "a storm off the sea" => "Storm",
            "wildfire" => "Wildfire",
            "a killing winter" => "Winter",
            _ => null,
        },
        _ => null,
    };

    /// <summary>What a person is remembered for. Nothing at all for most.</summary>
    private static string? FactOf(Figure figure, bool written)
    {
        bool ruled = figure.Offices.Any(office => office.Kind == OfficeKind.Ruler);
        if (!written && !ruled && figure.Epithet is null) return null;
        return figure.DeathCause switch
        {
            DeathCause.Battle => "Battle",
            DeathCause.Assassination or DeathCause.Poisoning => "Murder",
            DeathCause.Execution => "Executed",
            DeathCause.LostAtSea => "Sea",
            DeathCause.Accident => "Road",
            DeathCause.Duel => "Duel",
            _ => figure.AgeAtDeath >= 78 ? "Old" : ruled ? "Reign" : "Life",
        };
    }

    /// <summary>Something that a town may have died of, or null for anything else.</summary>
    private static string? Blow(WorldState world, HistoryEvent entry) => entry.Kind switch
    {
        EventKind.SettlementSacked => "Sack",
        EventKind.SettlementFamine => "Famine",
        EventKind.PlagueBegan or EventKind.PlagueSpread
            when Lost(entry) * 12 >= world.Settlements[entry.Subject].PeakPopulation => "Plague",
        EventKind.MineWorkedOut => "Mine",
        EventKind.FieldsWornOut => "Fields",
        EventKind.TownBurned => "Fire",
        _ => null,
    };

    private static int Lost(HistoryEvent entry) =>
        int.TryParse(entry.DataValue("lost"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int lost) ? lost : 0;

    // -----------------------------------------------------------------------
    // What an author wrote
    // -----------------------------------------------------------------------

    private static bool Protected(WorldState world, Seed seed)
    {
        if (world.Config.Features.HasFlag(WorldFeatures.FreeLegends)) return false;
        if (Written(world, seed.Place)) return true;
        return Written(world, seed.SubjectId) || Written(world, seed.WhoId);
    }

    internal static bool Written(WorldState world, Settlement town) =>
        IsWritten(world, town.CivilizationId) || IsWritten(world, town.FoundedBy);

    internal static bool Written(WorldState world, EntityId id) => id.Kind switch
    {
        EntityKind.Figure when world.Figures.Contains(id) =>
            IsWritten(world, world.Figures[id].CivilizationId) || world.History?.Casting.IsCast(world.Figures[id]) == true,
        EntityKind.Civilization => IsWritten(world, id),
        EntityKind.Settlement when world.Settlements.Contains(id) => Written(world, world.Settlements[id]),
        EntityKind.Artifact when world.Artifacts.Contains(id) => world.Artifacts[id].Provenance.Any(kept =>
            (!kept.SettlementId.IsNone && Written(world, world.Settlements[kept.SettlementId]))
            || (!kept.OwnerId.IsNone && Written(world, kept.OwnerId))),
        _ => false,
    };

    internal static bool IsWritten(WorldState world, EntityId realm) => world.Peoples?.IsWritten(realm) == true;

    // -----------------------------------------------------------------------
    // The telling
    // -----------------------------------------------------------------------

    private static Folktale? Tell(WorldState world, Seed seed, DetMap<string, int> used)
    {
        IRng rng = world.Root.Fork("folklore", (int)seed.Kind).Fork(seed.Fact, seed.SubjectId.ToDiscriminator()).Fork("year", seed.Year);
        var tellings = new List<FolktaleTelling>();
        int year = seed.Book?.CreatedYear ?? seed.Year + rng.NextInt(LivingMemory, LivingMemory + 40);
        // Nobody tells of a town under their own before they have one.
        bool under = seed.Kind == FolktaleKind.Ruin && !seed.WhoId.IsNone;
        if (under) year = Math.Max(year, world.Settlements[seed.WhoId].FoundedYear + 25);
        Settlement? teller = seed.Book is { } book
            ? world.Settlements[book.OriginSettlementId]
            : Teller(world, seed.Place, year, tellings, 1, rng);
        if (teller is not null && seed.Book is not null && !Free(world, teller)) return null;

        while (teller is not null && year <= world.EndYear && tellings.Count < MostTellings)
        {
            tellings.Add(Version(world, seed, teller, year, tellings.Count == 0 ? null : tellings[^1], used, rng.Fork("telling", tellings.Count)));
            year += rng.NextInt(60, 150);
            teller = Teller(world, teller, year, tellings, 5, rng);
        }

        return tellings.Count == 0 ? null : new Folktale(
            seed.Kind, seed.Fact, seed.SubjectId, seed.Place.Id, seed.WhoId, seed.Year, seed.Beast, seed.Events, tellings);
    }

    private static FolktaleTelling Version(
        WorldState world, Seed seed, Settlement teller, int year, FolktaleTelling? heard, DetMap<string, int> used, IRng rng)
    {
        int kind = (int)seed.Kind;
        bool under = seed.Kind == FolktaleKind.Ruin && !seed.WhoId.IsNone;
        bool newReason = heard is null || rng.Chance(0.45);
        bool newMarvel = heard is null || rng.Chance(0.45);
        bool newCustom = heard is null || rng.Chance(0.55) || !(newReason || newMarvel);

        EntityId foe = heard?.FoeId ?? EntityId.None;
        string reason = heard?.Reason ?? string.Empty;
        if (newReason || (foe == teller.CivilizationId && !foe.IsNone))
        {
            foe = EntityId.None;
            var fit = new List<string>(Reasons[kind]);
            if (seed.Kind is FolktaleKind.Ruin or FolktaleKind.Disaster)
            {
                CultureValues values = world.CultureOf(world.Civilizations[teller.CivilizationId]).Values;
                if (values.Piety > 0.5) fit.Add("Rites");
                if (values.Mercantile > 0.5) fit.Add("Bread");
                if (values.Aggression > 0.5) fit.Add("Oath");
                if (values.Learning > 0.5) fit.Add("Book");
                if (Foe(world, seed, teller, year) is { } enemy)
                {
                    fit.Add("Foe");
                    foe = enemy;
                }
            }

            fit.Remove(reason);
            reason = Fresh("reason", fit);
            if (reason != "Foe") foe = EntityId.None;
        }

        string marvel = heard?.Marvel ?? string.Empty;
        if (newMarvel)
        {
            Region country = world.Regions[seed.Place.RegionId];
            bool wet = country.IsCoastal || country.HasRiver;
            marvel = Fresh("marvel", (under ? UnderMarvels : Marvels[kind]).Where(one => one != marvel && (wet || one is not ("Bells" or "Drowned"))).ToList());
        }

        string custom = heard?.Custom ?? string.Empty;
        if (newCustom) custom = Fresh("custom", (under ? UnderCustoms : Customs[kind]).Where(one => one != custom).ToList());

        int said = heard?.Said ?? seed.Lost;
        if (said > 0) said = Rounded(said * rng.NextDouble(1.4, 2.6));
        return new FolktaleTelling(
            teller.Id, year, reason, marvel, custom, foe, said, heard is null && seed.Book is { } book ? book.Id : EntityId.None);

        string Fresh(string slot, List<string> lines)
        {
            string Key(string line) => slot + kind.ToString(CultureInfo.InvariantCulture) + line;
            int least = lines.Min(line => used.GetOrDefault(Key(line), 0));
            string chosen = rng.Fork(slot).Pick(lines.Where(line => used.GetOrDefault(Key(line), 0) == least).ToList());
            used[Key(chosen)] = least + 1;
            return chosen;
        }
    }

    private static int Rounded(double said)
    {
        int n = (int)said;
        int round = n >= 2000 ? 1000 : n >= 200 ? 100 : 10;
        return Math.Max(round, n / round * round);
    }

    /// <summary>The realm a teller thinks worst of, when it was there at the time and may be named.</summary>
    private static EntityId? Foe(WorldState world, Seed seed, Settlement teller, int year)
    {
        Civilization? foe = Rumours.Disliked(world, world.Civilizations[teller.CivilizationId], seed.Place.CivilizationId, year);
        if (foe is null || foe.FoundedYear > seed.Year) return null;
        return !world.Config.Features.HasFlag(WorldFeatures.FreeLegends) && IsWritten(world, foe.Id) ? null : foe.Id;
    }

    private static bool Free(WorldState world, Settlement town) =>
        world.Config.Features.HasFlag(WorldFeatures.FreeLegends) || !Written(world, town);

    /// <summary>One of the nearest towns of that year which does not tell it yet.</summary>
    private static Settlement? Teller(
        WorldState world, Settlement from, int year, List<FolktaleTelling> told, int among, IRng rng)
    {
        var near = new List<(double Distance, Settlement Town)>();
        foreach (Settlement town in world.Settlements)
        {
            if (town.FoundedYear > year || town.AbandonedYear <= year || !Free(world, town)) continue;
            if (told.Exists(one => one.TellerId == town.Id)) continue;
            near.Add((world.DistanceSquared(from.X, from.Z, town.X, town.Z), town));
        }

        near.Sort((one, other) => one.Distance.CompareTo(other.Distance) is var order and not 0
            ? order
            : one.Town.Id.CompareTo(other.Town.Id));
        return near.Count == 0 ? null : near[rng.Fork("teller", year).NextInt(Math.Min(among, near.Count))].Town;
    }
}
