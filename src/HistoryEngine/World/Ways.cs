using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>What became of a law or a feast by the last year. Explicit values: part of the export.</summary>
public enum WayState
{
    Kept = 0,

    /// <summary>Half kept: softened, shrunk, or a matter of manners.</summary>
    Bent = 1,
    Forgotten = 2,

    /// <summary>Struck out on purpose.</summary>
    Reversed = 3,
}

/// <summary>What something grew from.</summary>
/// <param name="Fact">The kind of fact.</param>
/// <param name="EventId">What the chronicle says of it, or -1 where it is the country itself.</param>
/// <param name="FoeId">The other realm in it.</param>
/// <param name="What">A good, a beast or a trade.</param>
internal sealed record WaySource(
    string Fact, int EventId, int Year, EntityId PlaceId, EntityId WhoId, EntityId FoeId, string? What);

/// <summary>How it stands in the last year, and what changed it.</summary>
/// <param name="Why">"Time" when nothing did.</param>
/// <param name="ById">The ruler or the faith that changed it.</param>
internal sealed record WayFate(WayState State, string Why, int Year, int EventId, EntityId ById, EntityId PlaceId);

/// <summary>Whom something was taken from, and through what.</summary>
internal sealed record WayTaken(EntityId FromId, string Through, int Year, int EventId);

/// <param name="HeldIn">The only town that has it, or none for the whole realm.</param>
internal sealed record WayLaw(
    string Kind, string Line, WaySource Source, int Year, EntityId RulerId, EntityId HeldIn, WayFate Fate, WayTaken? Taken);

/// <param name="Day">Counted as the chronicle counts, from the start of its year.</param>
/// <param name="Dated">Whether that is the day the chronicle gives, or only the one people settled on.</param>
/// <param name="Wear">Empty when nothing is worn for it. The same goes for <paramref name="Ban"/>.</param>
internal sealed record WayFeast(
    string Line, WaySource Source, int Since, int Day, bool Dated, string Food, string Wear, string Ban, EntityId HeldIn, WayFate Fate,
    WayTaken? Taken);

internal sealed record WaySaying(string Kind, string Line, WaySource Source, WayTaken? Taken);

/// <summary>The laws, feasts and sayings of one realm.</summary>
/// <param name="Seasons">What each part of the year is at its seat, or nothing where the year has no seasons.</param>
internal sealed record RealmWays(
    EntityId RealmId, IReadOnlyList<string> Seasons, List<WayLaw> Laws, List<WayFeast> Feasts, List<WaySaying> Sayings);

/// <summary>
/// The customs of a world: what each people made a law of, what it keeps a day for, and what it says.
/// </summary>
/// <remarks>
/// <para><b>A fact first.</b> Every one grows from something that happened to that people, or from the country it
/// lives in, and says which. What it values, how it is ruled and where it lives decide which line fits.</para>
///
/// <para><b>No two alike.</b> The realms draw in turn from one common stock, and a line that is drawn is gone. The only
/// way for two peoples to share one is to have taken it from the other, through an alliance, a tribute or a parting,
/// and that is said.</para>
///
/// <para><b>What an author wrote is left alone</b> unless <see cref="WorldFeatures.FreePeoples"/> is on: a written people gets
/// none, and no other people's customs name it.</para>
///
/// <para>Read off the finished history for the export. The words are in the viewer's language files, by the names
/// in <see cref="WayLines"/>.</para>
/// </remarks>
internal static class Ways
{
    private const int MostLaws = 9;
    private const int MostFeasts = 6;
    private const int MostSayings = 13;

    /// <summary>Of one realm's sayings, at most so many of a kind.</summary>
    private static int Most(string kind) => kind == "Proverb" ? 6 : 3;

    private sealed class Making
    {
        internal Making(Civilization realm, Settlement seat, CultureValues values, GovernmentForm government, IRng rng, RealmWays made)
        {
            Realm = realm;
            Seat = seat;
            Values = values;
            Government = government;
            Rng = rng;
            Made = made;
        }

        internal Civilization Realm { get; }

        internal Settlement Seat { get; }

        internal CultureValues Values { get; }

        internal GovernmentForm Government { get; }

        internal IRng Rng { get; }

        internal RealmWays Made { get; }

        internal List<WayFact> Facts { get; } = new();

        /// <summary>How often each fact was used, so that one bad year does not explain a whole people.</summary>
        internal DetMap<string, int> Used { get; } = new(StringComparer.Ordinal);

        internal int Laws { get; init; }

        internal int Feasts { get; init; }

        internal int Sayings { get; init; }
    }

    internal static List<RealmWays> Of(WorldState world)
    {
        WayFacts facts = WayFacts.Of(world);
        var all = new List<Making>();
        foreach (Civilization realm in world.Civilizations)
        {
            if (!facts.IsFree(realm.Id) || facts.SeatOf(realm) is not { } seat) continue;
            int stood = (realm.EndedYear ?? world.EndYear) - realm.FoundedYear;
            if (stood < 25) continue;
            int large = realm.PeakPopulation >= 20000 ? 1 : 0;
            var making = new Making(
                realm, seat, realm.BaseValues, world.CultureOf(realm).Government,
                world.Root.Fork("ways", realm.Id.ToDiscriminator()),
                new RealmWays(realm.Id, SeasonsAt(world, seat), new(), new(), new()))
            {
                Laws = Math.Min(MostLaws, 2 + (stood / 90) + large),
                Feasts = Math.Min(MostFeasts, 1 + (stood / 125) + large),
                Sayings = Math.Min(MostSayings, 3 + (stood / 65) + large),
            };
            making.Facts.AddRange(facts.About(realm));
            making.Facts.AddRange(OfNeighbours(world, facts, realm, seat));
            all.Add(making);
        }

        // In turns, so that the first realm does not empty the stock.
        var taken = new DetMap<string, int>(StringComparer.Ordinal);
        for (int round = 0; round < MostSayings; round++)
        {
            for (int i = 0; i < all.Count; i++)
            {
                Making one = all[(i + round) % all.Count];
                if (round < one.Laws) AddLaw(world, facts, one, taken, round);
                if (round < one.Feasts) AddFeast(world, facts, one, taken, round);
                if (round < one.Sayings) AddSaying(world, one, taken, round);
            }
        }

        foreach (Making one in all) Borrow(world, facts, one, all);
        foreach (Making one in all)
        {
            one.Made.Laws.Sort((a, b) => a.Year.CompareTo(b.Year) is var order and not 0 ? order : string.CompareOrdinal(a.Line, b.Line));
            one.Made.Feasts.Sort((a, b) => a.Day.CompareTo(b.Day) is var order and not 0 ? order : string.CompareOrdinal(a.Line, b.Line));
        }

        return all.Select(one => one.Made).Where(made => made.Laws.Count + made.Feasts.Count + made.Sayings.Count > 0).ToList();
    }

    // -----------------------------------------------------------------------
    // Which line fits
    // -----------------------------------------------------------------------

    /// <summary>The best line left for this realm, with the fact it grows from.</summary>
    private static (WayLine Line, WayFact Fact)? Draw(
        WorldState world, Making one, WayLine[] lines, DetMap<string, int> taken, string slot, int round,
        Func<WayLine, WayFact, double?> rate)
    {
        IRng rng = one.Rng.Fork(slot, round);
        (WayLine, WayFact)? best = null;
        double most = double.MinValue;
        for (int i = 0; i < lines.Length; i++)
        {
            WayLine line = lines[i];
            if (taken.ContainsKey(slot + line.Name) || !Suits(one, line.Needs)) continue;
            string[] wanted = line.Facts.Split(',');
            double luck = rng.Fork("line", i).NextDouble(0.0, 1.6);
            foreach (WayFact fact in one.Facts)
            {
                if (!Fits(world, wanted, line.Needs, fact) || rate(line, fact) is not { } rated) continue;
                double worth = rated + luck + (Characteristic(line.Needs) ? 1.0 : 0.0) + (fact.Weight >= 300 ? 0.3 : 0.0)
                    - (1.4 * one.Used.GetOrDefault(fact.Name, 0));
                if (worth <= most) continue;
                most = worth;
                best = (line, fact);
            }
        }

        if (best is { } chosen)
        {
            taken[slot + chosen.Item1.Name] = 1;
            one.Used[chosen.Item2.Name] = one.Used.GetOrDefault(chosen.Item2.Name, 0) + 1;
        }

        return best;
    }

    /// <summary>A people remembers its whole history, not one bad decade of it.</summary>
    private static double Crowded(IEnumerable<int> years, int year) => 0.8 * years.Count(one => Math.Abs(one - year) < 45);

    private static bool Characteristic(Need needs) =>
        (needs & (Need.Pious | Need.Merchant | Need.Warlike | Need.Learned | Need.Old | Need.New | Need.Crown | Need.Council | Need.Cold | Need.Dry)) != 0;

    /// <summary>Whether the people is one that would have it.</summary>
    private static bool Suits(Making one, Need needs)
    {
        CultureValues values = one.Values;
        bool elected = one.Government is GovernmentForm.Oligarchy or GovernmentForm.Republic;
        return (!needs.HasFlag(Need.Pious) || values.Piety >= 0.45)
            && (!needs.HasFlag(Need.Merchant) || values.Mercantile >= 0.45)
            && (!needs.HasFlag(Need.Warlike) || values.Aggression >= 0.45)
            && (!needs.HasFlag(Need.Learned) || values.Learning >= 0.45)
            && (!needs.HasFlag(Need.Old) || values.Tradition >= 0.5)
            && (!needs.HasFlag(Need.New) || values.Tradition < 0.5)
            && (!needs.HasFlag(Need.Crown) || !elected)
            && (!needs.HasFlag(Need.Council) || elected);
    }

    private static bool Fits(WorldState world, string[] wanted, Need needs, WayFact fact)
    {
        bool named = false;
        foreach (string name in wanted)
        {
            named |= name == fact.Name
                || (fact.What is not null && name.Length == fact.Name.Length + 1 + fact.What.Length
                    && name.StartsWith(fact.Name, StringComparison.Ordinal) && name[fact.Name.Length] == ':'
                    && name.EndsWith(fact.What, StringComparison.Ordinal));
        }

        return named
            && (!needs.HasFlag(Need.Place) || !fact.PlaceId.IsNone)
            && (!needs.HasFlag(Need.Foe) || !fact.FoeId.IsNone)
            && (!needs.HasFlag(Need.Who) || !fact.WhoId.IsNone)
            && (!needs.HasFlag(Need.What) || fact.What is not null)
            && (fact.PlaceId.IsNone || InCountry(world, needs, fact.PlaceId));
    }

    private static bool InCountry(WorldState world, Need needs, EntityId place)
    {
        Region region = world.Regions[place.Kind == EntityKind.Settlement ? world.Settlements[place].RegionId : place];
        return (!needs.HasFlag(Need.Coast) || region.IsCoastal)
            && (!needs.HasFlag(Need.River) || region.HasRiver)
            && (!needs.HasFlag(Need.Cold) || region.Temperature < 7.0)
            && (!needs.HasFlag(Need.Hot) || region.Temperature >= 18.0)
            && (!needs.HasFlag(Need.Dry) || region.Biome is Biome.Desert or Biome.Steppe or Biome.Savanna)
            && (!needs.HasFlag(Need.Wood) || region.Biome is Biome.TemperateForest or Biome.Taiga or Biome.TropicalForest);
    }

    // -----------------------------------------------------------------------
    // Laws
    // -----------------------------------------------------------------------

    private static void AddLaw(WorldState world, WayFacts facts, Making one, DetMap<string, int> taken, int round)
    {
        List<WayLaw> laws = one.Made.Laws;
        int last = one.Realm.EndedYear ?? world.EndYear;
        if (Draw(world, one, WayLines.Laws, taken, "law", round, (line, fact) => fact.Year > last - 2
                ? null
                : (-1.3 * laws.Count(law => law.Kind == line.Kind)) - Crowded(laws.Select(law => law.Source.Year), fact.Year)) is not { } drawn) return;

        IRng rng = one.Rng.Fork("law " + drawn.Line.Name);
        int year = Math.Min(last, drawn.Fact.Year + rng.NextInt(0, 5));
        EntityId heldIn = Local(world, one, drawn.Fact, rng, 0.3);
        laws.Add(new WayLaw(
            drawn.Line.Kind, drawn.Line.Name, SourceOf(drawn.Fact), year, facts.RulerIn(one.Realm, year), heldIn,
            FateOf(world, facts, one, year, heldIn, GoneWith(facts, drawn.Line, drawn.Fact), drawn.Line.Kind is "Taboo" or "Oath" or "Mourning" or "Marriage", rng), null));
    }

    private static WaySource SourceOf(WayFact fact) =>
        new(fact.Name, fact.EventId, fact.Year, fact.PlaceId, fact.WhoId, fact.FoeId, fact.What);

    /// <summary>The town that keeps it alone, when it happened there and not at the seat.</summary>
    private static EntityId Local(WorldState world, Making one, WayFact fact, IRng rng, double chance) =>
        fact.PlaceId.Kind == EntityKind.Settlement && world.Settlements[fact.PlaceId] is { StoodToTheEnd: true } town
            && town.CivilizationId == one.Realm.Id && town.Id != one.Realm.CapitalId && rng.Fork("local").Chance(chance)
            ? town.Id
            : EntityId.None;

    /// <summary>The town that takes it along when it is left, which is the one it speaks of.</summary>
    private static EntityId GoneWith(WayFacts facts, WayLine line, WayFact fact) =>
        line.Needs.HasFlag(Need.Place) && fact.Name != "Left" && facts.LeftIn(fact.PlaceId) is not null ? fact.PlaceId : EntityId.None;

    /// <summary>What became of it. An upheaval may strike it out or soften it, and time wears at what is left.</summary>
    private static WayFate FateOf(WorldState world, WayFacts facts, Making one, int year, EntityId heldIn, EntityId town, bool holy, IRng rng)
    {
        (int Year, int EventId) left = facts.LeftIn(town) ?? (int.MaxValue, -1);
        IRng fate = rng.Fork("fate");
        double hold = 0.35 + (0.5 * one.Values.Tradition);
        int met = 0;
        foreach (WayFacts.Upheaval blow in facts.UpheavalsOf(one.Realm))
        {
            if (blow.Year > left.Year) break;
            if (blow.Year <= year + 5) continue;
            if (blow.Name == "Fell")
            {
                WayState after = fate.Chance(0.45) ? WayState.Bent : WayState.Forgotten;
                return new WayFate(after, "Fell", blow.Year, blow.EventId, EntityId.None, EntityId.None);
            }

            // What a town keeps for itself outlives rulers.
            if (++met > 6 || !heldIn.IsNone) continue;
            double struck = (blow.Name == "Faith" ? holy ? 0.50 : 0.18 : blow.Name == "War" ? 0.10 : 0.14) * (1.2 - hold);
            if (!fate.Chance(struck)) continue;
            WayState state = blow.Name == "War" || fate.Chance(0.5) ? WayState.Bent : WayState.Reversed;
            if (blow.Name == "Throne" && blow.WhoId.IsNone) continue;
            // A rising undoes a law or leaves it. It does not soften one.
            if (blow.Name == "Revolt") state = WayState.Reversed;
            return new WayFate(state, blow.Name, blow.Year, blow.EventId, blow.WhoId, blow.PlaceId);
        }

        if (left.Year < world.EndYear) return new WayFate(WayState.Forgotten, "Empty", left.Year, left.EventId, EntityId.None, town);

        int age = world.EndYear - year;
        double worn = DetMath.Clamp01(age / 600.0) * (1.25 - hold);
        if (fate.Chance(worn)) return Unkept(fate.Chance(0.6) ? WayState.Bent : WayState.Forgotten, "Time");
        return Unkept(WayState.Kept, age > 150 && one.Values.Tradition > 0.6 && fate.Chance(0.6) ? "Strict" : "Plain");

        static WayFate Unkept(WayState state, string why) => new(state, why, 0, -1, EntityId.None, EntityId.None);
    }

    // -----------------------------------------------------------------------
    // Feasts
    // -----------------------------------------------------------------------

    private static void AddFeast(WorldState world, WayFacts facts, Making one, DetMap<string, int> taken, int round)
    {
        List<WayFeast> feasts = one.Made.Feasts;
        int last = one.Realm.EndedYear ?? world.EndYear;
        if (Draw(world, one, WayLines.Feasts, taken, "feast", round, (line, fact) => fact.Year > last - 4
                ? null
                : -Crowded(feasts.Select(feast => feast.Source.Year), fact.Year)) is not { } drawn) return;

        (WayLine line, WayFact fact) = drawn;
        IRng rng = one.Rng.Fork("feast " + line.Name);
        EntityId heldIn = Local(world, one, fact, rng, line.Needs.HasFlag(Need.Place) ? 0.6 : 0.35);
        (int day, bool dated) = DayOf(world, one, line, fact, rng);
        EntityId at = fact.PlaceId.Kind == EntityKind.Settlement ? fact.PlaceId : one.Seat.Id;
        DietaryRule diet = world.Religions.Contains(one.Realm.StateReligionId)
            ? world.Religions[one.Realm.StateReligionId].Character.Diet : DietaryRule.None;
        string food = Side(world, WayLines.Foods, "food", at, taken, rng, dish =>
            feasts.TrueForAll(feast => feast.Food != dish.Name)
            && !(diet == DietaryRule.TabooFlesh && dish.Needs.HasFlag(Need.Flesh))
            && !(diet == DietaryRule.TabooIntoxicants && dish.Needs.HasFlag(Need.Drink)));
        string[] without = line.Without.Split(',');
        int sides = rng.Fork("sides").NextInt(3);
        string wear = sides == 1 ? string.Empty : Side(world, WayLines.Wear, "wear", at, taken, rng, garment =>
            Array.IndexOf(without, garment.Name) < 0 && feasts.TrueForAll(feast => feast.Wear != garment.Name));
        string ban = sides == 0 ? string.Empty : Side(world, WayLines.Bans, "ban", at, taken, rng, rule =>
            Array.IndexOf(without, rule.Name) < 0 && feasts.TrueForAll(feast => feast.Ban != rule.Name));
        int since = fact.Year + rng.NextInt(1, 4);
        feasts.Add(new WayFeast(
            line.Name, SourceOf(fact), since, day, dated, food, wear, ban, heldIn, FateOf(world, facts, one, since, heldIn, GoneWith(facts, line, fact), holy: true, rng), null));
    }

    /// <summary>The least used dish, dress or ban that the country has.</summary>
    private static string Side(
        WorldState world, WayLine[] lines, string slot, EntityId at, DetMap<string, int> taken, IRng rng, Func<WayLine, bool> allowed)
    {
        List<WayLine> fit = lines.Where(line => allowed(line) && InCountry(world, line.Needs, at)).ToList();
        int least = fit.Min(line => taken.GetOrDefault(slot + line.Name, 0));
        string chosen = rng.Fork(slot).Pick(fit.Where(line => taken.GetOrDefault(slot + line.Name, 0) == least).ToList()).Name;
        taken[slot + chosen] = least + 1;
        return chosen;
    }

    /// <summary>The day the chronicle gives, or one that people settled on in the season that fits.</summary>
    private static (int Day, bool Dated) DayOf(WorldState world, Making one, WayLine line, WayFact fact, IRng rng)
    {
        Calendar calendar = world.Config.Calendar;
        IReadOnlyList<string> seasons = one.Made.Seasons;
        int length = calendar.DaysPerSeason;
        if (fact.Day > 0 && fact.Day < calendar.DaysPerYear)
        {
            string? told = SeasonIn(fact.Season);
            if (seasons.Count == 0 || told is null || seasons[fact.Day / length] == told) return (fact.Day, true);

            // The chronicle named the season in which the news came. The feast is held in that one.
            for (int i = 0; i < seasons.Count; i++)
            {
                if (seasons[i] == told) return (Free(i), false);
            }
        }

        string wanted = line.Kind.Length > 0 ? line.Kind : fact.Name switch
        {
            "Winter" => "Winter",
            "Flood" => "Spring",
            "Storm" or "Famine" => "Autumn",
            "Wildfire" or "Fire" => "Summer",
            _ => string.Empty,
        };
        for (int i = 0; i < seasons.Count; i++)
        {
            if (seasons[i] == wanted) return (Free(i), false);
        }

        return (Free(rng.Fork("season").NextInt(calendar.SeasonsPerYear)), false);

        // People do not choose a day that is taken. Two feasts on one day are two things that happened on it.
        int Free(int season)
        {
            IRng days = rng.Fork("day");
            int day = 0;
            for (int tries = 0; tries < 8; tries++)
            {
                day = Math.Max(1, (season * length) + days.NextInt(length));
                if (!one.Made.Feasts.Exists(feast => Math.Abs(feast.Day - day) < 6)) break;
            }

            return day;
        }
    }

    /// <summary>The lender's day, or half a year from it where that is needed for a harvest to be one.</summary>
    private static int InSeason(WorldState world, Making one, Making lender, WayFeast feast)
    {
        Calendar calendar = world.Config.Calendar;
        IReadOnlyList<string> here = one.Made.Seasons, there = lender.Made.Seasons;
        int season = feast.Day / calendar.DaysPerSeason;
        bool bound = Array.Find(WayLines.Feasts, line => line.Name == feast.Line)!.Kind.Length > 0;
        return !bound || here.Count == 0 || there.Count == 0 || here[season] == there[season]
            ? feast.Day
            : (feast.Day + (calendar.DaysPerYear / 2)) % calendar.DaysPerYear;
    }

    private static string? SeasonIn(string? name)
    {
        if (name is null) return null;
        foreach (string season in new[] { "Winter", "Spring", "Summer", "Autumn" })
        {
            if (name.EndsWith(season.ToLowerInvariant(), StringComparison.Ordinal)) return season;
        }

        return null;
    }

    /// <summary>What each season is on a town's ground, or nothing where the year has no such names.</summary>
    internal static IReadOnlyList<string> SeasonsAt(WorldState world, Settlement seat)
    {
        var names = new List<string>();
        int count = world.Config.Calendar.SeasonsPerYear;
        for (int season = 0; season < count; season++)
        {
            string? name = SeasonIn(Seasons.Name(
                world.Regions[seat.RegionId], season, count, world.Config.WorldSize, world.Config.Latitudes));
            if (name is null) return Array.Empty<string>();
            names.Add(name);
        }

        return names;
    }

    // -----------------------------------------------------------------------
    // Sayings
    // -----------------------------------------------------------------------

    private static void AddSaying(WorldState world, Making one, DetMap<string, int> taken, int round)
    {
        List<WaySaying> sayings = one.Made.Sayings;
        if (Draw(world, one, WayLines.Sayings, taken, "saying", round, (line, fact) =>
            {
                int same = sayings.Count(saying => saying.Kind == line.Kind);
                if (same >= Most(line.Kind)) return null;
                // One name for a neighbour, and one for a town.
                if (line.Kind == "People" && sayings.Exists(saying => saying.Kind == "People" && saying.Source.FoeId == fact.FoeId)) return null;
                if (line.Kind == "Town" && sayings.Exists(saying => saying.Kind == "Town" && saying.Source.PlaceId == fact.PlaceId)) return null;
                // The town may have changed hands since. A people names its own.
                if (line.Kind == "Town" && world.Settlements[fact.PlaceId].CivilizationId != one.Realm.Id) return null;
                // Nobody gives a new name to a town that is no longer there, unless that is why it has one.
                if (line.Kind == "Town" && fact.Name != "Left" && !world.Settlements[fact.PlaceId].StoodToTheEnd) return null;
                return (line.Kind == "Proverb" ? 0.4 : 0.0) - (0.8 * same) - Crowded(sayings.Select(saying => saying.Source.Year), fact.Year);
            }) is not { } drawn) return;
        sayings.Add(new WaySaying(drawn.Line.Kind, drawn.Line.Name, SourceOf(drawn.Fact), null));
    }

    /// <summary>What a people saw happen to those next to it, or knows of them.</summary>
    private static IEnumerable<WayFact> OfNeighbours(WorldState world, WayFacts facts, Civilization realm, Settlement seat)
    {
        int last = realm.EndedYear ?? world.EndYear;
        var near = new List<(double Distance, Civilization Realm)>();
        foreach (Civilization other in world.Civilizations)
        {
            if (other.Id == realm.Id || !facts.IsFree(other.Id) || facts.SeatOf(other) is not { } there) continue;
            if (Math.Min(last, other.EndedYear ?? world.EndYear) - Math.Max(realm.FoundedYear, other.FoundedYear) < 40) continue;
            near.Add((world.DistanceSquared(seat.X, seat.Z, there.X, there.Z), other));
        }

        near.Sort((one, other) => one.Distance.CompareTo(other.Distance) is var order and not 0
            ? order
            : one.Realm.Id.CompareTo(other.Realm.Id));
        foreach ((_, Civilization other) in near.Take(4))
        {
            WayFact? trade = null;
            foreach (WayFact fact in facts.About(other))
            {
                if (fact.Year < realm.FoundedYear || fact.Year > last) continue;
                if (fact.Name == "Trade" && (trade is null || fact.Weight > trade.Weight)) trade = fact;
                string? name = fact.Name switch
                {
                    "BadCoin" or "Revolt" or "Dear" or "NewFaith" or "Quarrel" or "Child" or "Flood" => "Their" + fact.Name,
                    "Murdered" => "TheirMurder",
                    _ => null,
                };
                if (name is not null) yield return fact with { Name = name, FoeId = other.Id };
            }

            if (trade is not null) yield return trade with { Name = "TheirTrade", FoeId = other.Id };
        }
    }

    // -----------------------------------------------------------------------
    // What one people has from another
    // -----------------------------------------------------------------------

    /// <summary>Names that say where they are from do not travel.</summary>
    private static bool Travels(WayLine[] lines, string name) =>
        (Array.Find(lines, line => line.Name == name)!.Needs & (Need.Place | Need.Foe | Need.Who | Need.What)) == 0;

    private static void Borrow(WorldState world, WayFacts facts, Making one, List<Making> all)
    {
        int last = one.Realm.EndedYear ?? world.EndYear;
        var from = new List<EntityId>();
        foreach (WayFact contact in one.Facts.OrderBy(fact => fact.Name == "Secession" ? 0 : fact.Name == "Ally" ? 2 : 1).ThenBy(fact => fact.EventId))
        {
            if (from.Count >= 2 || contact.Name is not ("Secession" or "Annexed" or "Homage" or "Ally")) continue;
            if (from.Contains(contact.FoeId) || contact.Year > last - 10) continue;
            Making? lender = all.Find(other => other.Realm.Id == contact.FoeId);
            if (lender is null) continue;

            IRng rng = one.Rng.Fork("borrow", contact.EventId);
            bool parted = contact.Name == "Secession";
            // Allies keep to their own ways more often than not.
            if (contact.Name == "Ally" && !rng.Fork("ally").Chance(0.35)) continue;
            var taken = new WayTaken(contact.FoeId, contact.Name, contact.Year, contact.EventId);
            int before = one.Made.Laws.Count + one.Made.Feasts.Count + one.Made.Sayings.Count;
            int when = parted ? contact.Year : Math.Min(last, contact.Year + rng.NextInt(3, 25));

            if (parted || rng.Fork("law").Chance(0.5))
            {
                foreach (WayLaw law in lender.Made.Laws
                    .Where(law => law.Taken is null && law.HeldIn.IsNone && law.Year < contact.Year && Travels(WayLines.Laws, law.Line)).Take(parted ? 2 : 1).ToList())
                {
                    one.Made.Laws.Add(law with
                    {
                        Year = when, RulerId = facts.RulerIn(one.Realm, when), Taken = taken,
                        Fate = FateOf(world, facts, one, when, EntityId.None, EntityId.None, holy: false, rng.Fork(law.Line)),
                    });
                }
            }

            if (parted || one.Made.Laws.Count + one.Made.Feasts.Count + one.Made.Sayings.Count == before)
            {
                WayFeast? feast = lender.Made.Feasts.Find(feast =>
                    feast.Taken is null && feast.HeldIn.IsNone && feast.Since < contact.Year && Travels(WayLines.Feasts, feast.Line));
                if (feast is not null)
                {
                    one.Made.Feasts.Add(feast with
                    {
                        Day = InSeason(world, one, lender, feast), Since = when, Taken = taken, Fate = FateOf(world, facts, one, when, EntityId.None, EntityId.None, holy: true, rng.Fork(feast.Line)),
                    });
                }
            }

            if (parted || rng.Fork("saying").Chance(0.3))
            {
                one.Made.Sayings.AddRange(lender.Made.Sayings
                    .Where(saying => saying.Taken is null && saying.Source.Year < contact.Year && Travels(WayLines.Sayings, saying.Line)).Take(parted ? 3 : 1)
                    .Select(saying => saying with { Taken = taken }).ToList());
            }

            if (one.Made.Laws.Count + one.Made.Feasts.Count + one.Made.Sayings.Count > before) from.Add(contact.FoeId);
        }
    }
}
