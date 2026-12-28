using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>What sort of paper it is. Explicit values: part of the export.</summary>
public enum PaperKind
{
    Letter = 0,

    /// <summary>A peace, a truce or an alliance.</summary>
    Treaty = 1,
    Trial = 2,

    /// <summary>Something nailed to a gate.</summary>
    Notice = 3,
    Travel = 4,
    Will = 5,

    /// <summary>What a commander or a governor writes to whoever sent them.</summary>
    Report = 6,

    /// <summary>What a town asks of its ruler.</summary>
    Petition = 7,
    Account = 8,
}

/// <summary>Who keeps the paper in the last year. Explicit values: part of the export.</summary>
public enum PaperKeeper
{
    /// <summary>A library, a university or a monastery.</summary>
    House = 0,
    Family = 1,

    /// <summary>The chest of a town council.</summary>
    Town = 2,

    /// <summary>Nobody: it lies in a ruin.</summary>
    Ruin = 3,
}

/// <summary>One paper: who wrote it, to whom, about what, and the names of its passages in reading order.</summary>
/// <param name="Case">The situation it was written in, such as <c>Report.Lost</c>.</param>
/// <param name="Day">Which day it is, of that season or else of the year, from 1.</param>
/// <param name="Dating">How its author counts the years: <c>Reign</c>, <c>Founding</c>, <c>Faith</c>, or since a bad year of the town.</param>
/// <param name="DatingCount">Which year that is.</param>
/// <param name="AnswersTo">The place in the list of the paper on the other side of the same matter, or -1.</param>
/// <param name="Bend">What the author leaves out or bends, by name.</param>
/// <param name="Damage">What was done to it, by name, or null for a whole one.</param>
/// <param name="DamageEvent">The event that did it, or -1.</param>
/// <param name="Goods">For an account: what was sold, how many, and for how much.</param>
public sealed record Paper(
    PaperKind Kind, string Case, int Year, int Day, string? Season, string Dating, int DatingCount,
    EntityId AuthorId, EntityId ToId, EntityId PlaceId, EntityId RealmId,
    IReadOnlyList<string> Lines, DetMap<string, EntityId> Names, DetMap<string, int> Numbers, DetMap<string, string> Words,
    IReadOnlyList<int> Events, string Bend, int AnswersTo,
    PaperKeeper Keeper, EntityId KeptAt, EntityId KeptBy, string? Damage, int DamageEvent,
    IReadOnlyList<(string Good, int Count, int Price)> Goods);

/// <summary>
/// The papers of a world: what people of the time wrote to each other, each from where its author stood.
/// </summary>
/// <remarks>
/// <para><b>A fact first.</b> Every paper is written because of an event the chronicle holds, by somebody who was there, to somebody
/// they had reason to write to. Its facts are fixed here. What the author makes of them is chosen from whole passages, by
/// what happened and by who the author is.</para>
///
/// <para><b>It may lie.</b> Next to each paper stands what the author leaves out, bends, or could not know. A number that an
/// author changes is changed here, and both numbers are given.</para>
///
/// <para>Worked out from the finished history for the export. The words are in the viewer's language files, by the names
/// in <see cref="PaperLines"/>. Nothing is written by, to or about an author's own people, unless
/// <see cref="WorldFeatures.FreePeoples"/> is on.</para>
/// </remarks>
internal static partial class Papers
{
    private const int MostPapers = 90;

    /// <summary>What a copyist may write underneath: <c>note</c> in the language files.</summary>
    internal const int CopyistNotes = 7;

    /// <summary>Papers for each kind out of a hundred, in the order of <see cref="PaperKind"/>.</summary>
    private static readonly double[] Share = { 34, 9, 9, 13, 6, 6, 10, 8, 5 };

    /// <summary>A paper in the making.</summary>
    private sealed class Draft
    {
        internal Draft(string name, int year, int day, EntityId author, EntityId to, EntityId place, params int[] events)
        {
            Case = name;
            Kind = Enum.Parse<PaperKind>(name.Substring(0, name.IndexOf('.')));
            Year = year;
            Day = day;
            Author = author;
            To = to;
            Place = place;
            Events.AddRange(events);
        }

        internal string Case { get; }

        internal PaperKind Kind { get; }

        internal int Year { get; }

        internal int Day { get; }

        internal EntityId Author { get; }

        internal EntityId To { get; }

        internal EntityId Place { get; }

        /// <summary>The realm whose way of counting years is used.</summary>
        internal EntityId Realm { get; set; } = EntityId.None;

        internal List<int> Events { get; } = new();

        internal DetMap<string, EntityId> Names { get; } = new(StringComparer.Ordinal);

        internal DetMap<string, int> Numbers { get; } = new(StringComparer.Ordinal);

        internal DetMap<string, string> Words { get; } = new(StringComparer.Ordinal);

        internal List<string> Tags { get; } = new();

        /// <summary>What could be said beside it. One is taken.</summary>
        internal List<string> Bends { get; } = new();

        /// <summary>Where it went, when that is not where the addressee lives.</summary>
        internal EntityId SentTo { get; set; } = EntityId.None;

        internal List<(string Good, int Count, int Price)> Goods { get; } = new();

        /// <summary>Whether too few died for anybody to write in such words.</summary>
        internal bool Slight { get; set; }

        internal void Tag(bool when, string tag)
        {
            if (when && !Tags.Contains(tag)) Tags.Add(tag);
        }
    }

    /// <summary>Papers that go together, and what they rest on. Made only when it is chosen.</summary>
    private sealed record Seed(string Case, int Year, EntityId Realm, double Weight, Func<Draft[]?> Make);

    internal static List<Paper> Of(WorldState world)
    {
        var facts = new PaperFacts(world);
        var seeds = new List<Seed>();
        Gather(world, facts, seeds);

        int years = world.EndYear - world.StartYear + 1;
        int wanted = Math.Min(MostPapers, 20 + (years * 3 / 50));
        var drafts = Choose(world, seeds, wanted);

        var used = new DetMap<string, int>(StringComparer.Ordinal);
        var papers = new List<Paper>();
        foreach (Draft[] group in drafts)
        {
            int first = papers.Count;
            for (int i = 0; i < group.Length; i++)
            {
                papers.Add(Write(world, facts, group[i], group.Length == 1 ? -1 : first + (1 - i), i == 0 ? null : papers[first], used));
            }
        }

        return papers;
    }

    // -----------------------------------------------------------------------
    // Which ones
    // -----------------------------------------------------------------------

    /// <summary>One at a time, the kind, the case, the realm and the century that have had least first.</summary>
    private static List<Draft[]> Choose(WorldState world, List<Seed> seeds, int wanted)
    {
        IRng rng = world.Root.Fork("papers").Fork("choice");
        var pool = new List<(Seed Seed, double Luck)>();
        foreach (IGrouping<string, Seed> group in seeds.GroupBy(seed => seed.Case))
        {
            // The heaviest, and as many spread over the years: small lives leave papers too.
            List<Seed> all = group.ToList();
            var kept = new List<Seed>(all.OrderByDescending(seed => seed.Weight).Take(12));
            double step = Math.Max(1.0, all.Count / 24.0);
            for (int i = 0; i < 24 && (int)(i * step) < all.Count; i++)
                if (!kept.Contains(all[(int)(i * step)])) kept.Add(all[(int)(i * step)]);
            double most = Math.Max(1.0, kept.Max(seed => seed.Weight));
            for (int i = 0; i < kept.Count; i++)
                pool.Add((kept[i], (0.7 * kept[i].Weight / most) + rng.Fork(group.Key, i).NextDouble(0.0, 0.8)));
        }

        var kinds = new double[Share.Length];
        var cases = new DetMap<string, int>(StringComparer.Ordinal);
        var realms = new DetMap<EntityId, int>();
        var times = new DetMap<int, int>();
        var writers = new List<EntityId>();
        var told = new List<int>();
        var chosen = new List<Draft[]>();
        int count = 0;
        while (count < wanted && pool.Count > 0)
        {
            int best = -1;
            double least = double.MaxValue;
            for (int i = 0; i < pool.Count; i++)
            {
                Seed seed = pool[i].Seed;
                int kind = (int)Enum.Parse<PaperKind>(seed.Case.Substring(0, seed.Case.IndexOf('.')));
                double cost = (kinds[kind] / Share[kind] * 34.0) + (cases.GetOrDefault(seed.Case, 0) * 3.0)
                    + (realms.GetOrDefault(seed.Realm, 0) * 0.35) + (times.GetOrDefault(seed.Year / 50, 0) * 0.5) - (pool[i].Luck * 2.0);
                if (cost >= least) continue;
                least = cost;
                best = i;
            }

            Seed taken = pool[best].Seed;
            pool.RemoveAt(best);
            if (taken.Make() is not { } group) continue;
            if (Array.Exists(group, draft => draft.Slight)) continue;
            if (Array.Exists(group, draft => draft.Author.Kind == EntityKind.Figure && writers.Contains(draft.Author))) continue;
            if (Array.Exists(group, draft => draft.Events.Exists(told.Contains)) || Array.Exists(group, draft => Protected(world, draft))) continue;

            chosen.Add(group);
            count += group.Length;
            cases[taken.Case] = cases.GetOrDefault(taken.Case, 0) + 1;
            realms[taken.Realm] = realms.GetOrDefault(taken.Realm, 0) + 1;
            times[taken.Year / 50] = times.GetOrDefault(taken.Year / 50, 0) + 1;
            foreach (Draft draft in group)
            {
                kinds[(int)draft.Kind]++;
                writers.Add(draft.Author);
                told.AddRange(draft.Events);
            }
        }

        return chosen.OrderBy(group => group[0].Year).ThenBy(group => group[0].Day).ThenBy(group => group[0].Case, StringComparer.Ordinal)
            .ThenBy(group => group[0].Author).ToList();
    }

    private static bool Protected(WorldState world, Draft draft)
    {
        if (world.Config.Features.HasFlag(WorldFeatures.FreePeoples) || world.Peoples is null) return false;
        if (Folklore.IsWritten(world, draft.Realm)) return true;
        if (new[] { draft.Author, draft.To, draft.Place, draft.SentTo }.Concat(draft.Names.Values).Any(id => About(world, id))) return true;
        return draft.Events.Exists(id => world.Chronicle.Events[id].References().Any(one => About(world, one)));
    }

    /// <summary>Whether something belongs to a written people, or has one in it.</summary>
    private static bool About(WorldState world, EntityId id) => id.Kind switch
    {
        EntityKind.War when world.Wars.Contains(id) =>
            world.Wars[id].Attackers.Concat(world.Wars[id].Defenders).Any(realm => Folklore.IsWritten(world, realm)),
        EntityKind.Battle when world.Battles.Contains(id) =>
            Folklore.IsWritten(world, world.Battles[id].AttackerId) || Folklore.IsWritten(world, world.Battles[id].DefenderId),
        EntityKind.Region when world.Regions.Contains(id) => Folklore.IsWritten(world, world.Regions[id].Owner),
        EntityKind.Religion when world.Religions.Contains(id) =>
            world.Civilizations.Any(realm => realm.CultureId == world.Religions[id].CultureId && Folklore.IsWritten(world, realm.Id)),
        EntityKind.HouseOfLetters when world.HousesOfLetters.Contains(id) => Folklore.Written(world, world.HousesOfLetters[id].SettlementId),
        _ => Folklore.Written(world, id),
    };

    // -----------------------------------------------------------------------
    // The writing
    // -----------------------------------------------------------------------

    private static Paper Write(WorldState world, PaperFacts facts, Draft draft, int other, Paper? first, DetMap<string, int> used)
    {
        IRng rng = world.Root.Fork("papers", draft.Year).Fork(draft.Case, draft.Author.ToDiscriminator()).Fork("text", draft.Events.Count == 0 ? 0 : draft.Events[0]);
        Persona(world, facts, draft);
        List<string> beside = Setting(world, facts, draft);
        if (first is not null)
        {
            beside.Add(first.Case);
            beside.AddRange(first.Lines);
        }

        var lines = new List<string>();
        foreach (PaperLines.Slot slot in PaperLines.Of(draft.Case))
        {
            if (slot.Maybe && !rng.Fork("maybe", lines.Count).Chance(0.55)) continue;
            List<PaperLines.Line> fit = slot.Lines.Where(line => Array.TrueForAll(
                line.Needs, need => need[0] == '!' ? !draft.Tags.Contains(need.Substring(1)) : draft.Tags.Contains(need))
                && Clash.Fits(PaperLines.Clashes, line.Key, beside)).ToList();
            if (fit.Count == 0) continue;

            // The least used first. Between two of those, the one that was written for this very fact.
            int Cost(PaperLines.Line line) => (used.GetOrDefault(line.Key, 0) * 2) + (line.Needs.Length == 0 || line.Needs[0][0] == '!' ? 1 : 0);
            int least = fit.Min(Cost);
            string key = rng.Fork("line", lines.Count).Pick(fit.Where(line => Cost(line) == least).ToList()).Key;
            used[key] = used.GetOrDefault(key, 0) + 1;
            lines.Add(key);
            beside.Add(key);
        }

        string bend = "None";
        // "Name@line" is only true of a text that has that line.
        draft.Bends.RemoveAll(one => one.Contains('@') && !lines.Contains(one.Substring(one.IndexOf('@') + 1)));
        for (int i = 0; i < draft.Bends.Count; i++) draft.Bends[i] = draft.Bends[i].Split('@')[0];
        if (draft.Bends.Count > 0)
        {
            int least = draft.Bends.Min(one => used.GetOrDefault("bend." + one, 0));
            bend = rng.Fork("bend").Pick(draft.Bends.Where(one => used.GetOrDefault("bend." + one, 0) == least).ToList());
            used["bend." + bend] = least + 1;
        }

        (string dating, int count) = Dating(world, facts, draft);
        string? season = SeasonOf(world, draft.Place, draft.Day);
        int day = 1 + (season is null ? draft.Day : draft.Day % world.Config.Calendar.DaysPerSeason);
        (PaperKeeper keeper, EntityId at, EntityId by) = Kept(world, facts, draft, rng.Fork("kept"));
        (string? damage, int cause) = DamageOf(world, facts, draft, keeper, at, by, lines.Count, rng.Fork("damage"));

        if (damage == "Copied")
        {
            // Each copyist adds a word of their own.
            int note = Enumerable.Range(1, CopyistNotes).OrderBy(n => used.GetOrDefault("note." + n.ToString(CultureInfo.InvariantCulture), 0)).First();
            damage += note.ToString(CultureInfo.InvariantCulture);
            string name = "note." + note.ToString(CultureInfo.InvariantCulture);
            used[name] = used.GetOrDefault(name, 0) + 1;
        }

        return new Paper(
            draft.Kind, draft.Case, draft.Year, day, season, dating, count, draft.Author, draft.To, draft.Place, draft.Realm, lines,
            draft.Names, draft.Numbers, draft.Words, draft.Events, bend, other, keeper, at, by, damage, cause, draft.Goods);
    }

    /// <summary>What a passage must not contradict: the case and its tags, the season, the place, and how far the letter goes.</summary>
    internal static List<string> Setting(WorldState world, PaperFacts facts, string name, IEnumerable<string> tags, int year, int day, EntityId place, EntityId to, int before)
    {
        var all = new List<string>(tags) { name };
        Region country = world.Regions[world.Settlements[place].RegionId];
        all.Add(SeasonOf(world, place, day) ?? PaperLines.NoSeason);
        double Warmth(int season) => Seasons.Warmth(country, season, 4, world.Config.WorldSize, world.Config.Latitudes);
        if (Math.Min(Warmth(0), Warmth(2)) > Seasons.CampaignFloor) all.Add(PaperLines.NoFrost);
        if (!country.IsCoastal) all.Add(PaperLines.Inland);
        all.Add(facts.HadWalls(place, before) ? PaperLines.Walled : PaperLines.NoWalls);
        if (to.Kind == EntityKind.Figure) all.Add(facts.Home(world.Figures[to], year) == place ? PaperLines.Near : PaperLines.Far);
        else if (to == place) all.Add(PaperLines.Near);
        return all;
    }

    private static List<string> Setting(WorldState world, PaperFacts facts, Draft draft) => Setting(
        world, facts, draft.Case, draft.Tags, draft.Year, draft.Day, draft.Place, draft.To, draft.Events.Count == 0 ? int.MaxValue : draft.Events[0]);

    /// <summary>What sort of person writes: temper, values, age, wounds, grief and quarrels, as the history has them that year.</summary>
    private static void Persona(WorldState world, PaperFacts facts, Draft draft)
    {
        Titled(world, facts, draft, "to", draft.To);
        Titled(world, facts, draft, "author", draft.Author);
        draft.Tag(draft.To.Kind == EntityKind.Settlement, "Town");
        draft.Tag(draft.Author.Kind == EntityKind.Settlement, "Council");
        if (draft.Author.Kind != EntityKind.Figure) return;

        Figure who = world.Figures[draft.Author];
        CultureValues values = who.Disposition.Values;
        int age = who.AgeIn(draft.Year);
        draft.Numbers["age"] = age;
        draft.Tag(values.Piety > 0.66, "Devout");
        draft.Tag(values.Piety < 0.3, "Worldly");
        draft.Tag(values.Aggression > 0.66, "Harsh");
        draft.Tag(values.Aggression < 0.34, "Mild");
        draft.Tag(values.Mercantile > 0.7, "Mercantile");
        draft.Tag(values.Learning > 0.66 || who.Occupation == Occupation.Scribe, "Learned");
        draft.Tag(values.Tradition > 0.7, "Traditional");
        draft.Tag(age >= 62, "Old");
        draft.Tag(age <= 22, "Young");
        draft.Tag(who.Occupation == Occupation.Soldiery, "Soldier");
        draft.Tag(who.Craft != Craft.None, "Craft");
        OfficeHolding? office = facts.OfficeOf(who, draft.Year);
        draft.Tag(office?.Kind is OfficeKind.Ruler or OfficeKind.Regent, "Ruler");
        draft.Tag(office is null && values.Learning < 0.5 && who.Occupation is Occupation.Guild or Occupation.Soldiery or Occupation.None, "Dictated");
        draft.Tag(who.Injuries.Exists(one => one.Permanent && one.Year < draft.Year), "Wounded");

        foreach (SalientMemory memory in who.Memories)
        {
            if (memory.Kind != MemoryKind.Bereavement || memory.Year > draft.Year - 1 || memory.Year < draft.Year - 4) continue;
            if (memory.AboutId.Kind != EntityKind.Figure || memory.AboutId == draft.To || draft.Names.Values.Contains(memory.AboutId)) continue;
            bool near = who.SpouseIds.Contains(memory.AboutId) || who.ChildIds.Contains(memory.AboutId) || who.Parents().Contains(memory.AboutId);
            if (!near || About(world, memory.AboutId)) continue;
            draft.Names["mourned"] = memory.AboutId;
            draft.Tag(true, "Grieving");
            break;
        }

        foreach (FigureDispute dispute in who.Disputes)
        {
            EntityId rival = dispute.Other(who.Id);
            if (dispute.StartYear >= draft.Year || dispute.EndYear <= draft.Year || rival == draft.To || draft.Names.Values.Contains(rival)) continue;
            if (!PaperFacts.Lives(world.Figures[rival], draft.Year) || About(world, rival)) continue;
            draft.Names["rival"] = rival;
            draft.Tag(true, "Rival");
            break;
        }

        foreach (Figure child in facts.Children(who))
        {
            if (child.AgeIn(draft.Year) is < 3 or > 14 || child.DeathYear <= draft.Year || About(world, child.Id)) continue;
            draft.Names["child"] = child.Id;
            draft.Tag(true, "Child");
            break;
        }

        // What nobody could know when it was written.
        if (draft.Kind == PaperKind.Letter && who.DeathYear is int died && died - draft.Year <= 3) Later("AuthorDied", died);
        if (draft.Kind == PaperKind.Letter && draft.To.Kind == EntityKind.Figure && world.Figures[draft.To].DeathYear is int gone && gone - draft.Year <= 3) Later("ReaderDied", gone);

        void Later(string name, int year)
        {
            if (draft.Case is "Letter.Passed" or "Letter.Plot") return;
            draft.Bends.Add(name);
            draft.Numbers["later"] = year - draft.Year;
        }
    }

    /// <summary>Names somebody, with the title they bore that year.</summary>
    private static void Titled(WorldState world, PaperFacts facts, Draft draft, string slot, EntityId id)
    {
        if (id.IsNone) return;
        draft.Names[slot] = id;
        if (id.Kind == EntityKind.Figure && facts.OfficeOf(world.Figures[id], draft.Year) is { } office) draft.Words[slot + "Title"] = office.Title;
    }

    private static string? SeasonOf(WorldState world, EntityId place, int day)
    {
        Calendar calendar = world.Config.Calendar;
        return Seasons.Quarter(
            world.Regions[world.Settlements[place].RegionId], day / calendar.DaysPerSeason, calendar.SeasonsPerYear,
            world.Config.WorldSize, world.Config.Latitudes);
    }

    /// <summary>
    /// How this people counts years: by reign, by the founding of the town, by the founding of its faith, or, among those with a chief,
    /// by the last bad year everybody remembers.
    /// </summary>
    private static (string Name, int Count) Dating(WorldState world, PaperFacts facts, Draft draft)
    {
        Settlement town = world.Settlements[draft.Place];
        if (world.Civilizations.Contains(draft.Realm))
        {
            Civilization realm = world.Civilizations[draft.Realm];
            GovernmentForm rule = world.CultureOf(realm).Government;
            if (rule == GovernmentForm.Chiefdom)
            {
                foreach (HistoryEvent blow in facts.Blows(town.Id).Reverse())
                {
                    if (blow.Year >= draft.Year || blow.Year < draft.Year - 30) continue;
                    string? since = blow.Kind switch
                    {
                        EventKind.TownBurned => "Fire",
                        EventKind.SettlementSacked => "Sack",
                        EventKind.SettlementFamine => "Hunger",
                        EventKind.PlagueBegan or EventKind.PlagueSpread => "Sickness",
                        _ => null,
                    };
                    if (since is not null) return (since, draft.Year - blow.Year);
                }
            }
            else if (rule == GovernmentForm.Theocracy && world.Religions.Contains(realm.StateReligionId)
                && world.Religions[realm.StateReligionId] is { FounderId.IsNone: false } faith && faith.FoundedYear < draft.Year && !About(world, faith.FounderId))
            {
                draft.Names["by"] = faith.FounderId;
                return ("Faith", draft.Year - faith.FoundedYear);
            }
            else if (rule is GovernmentForm.Monarchy or GovernmentForm.Republic && facts.Holder(realm.Id, OfficeKind.Ruler, draft.Year) is ({ } ruler, { } office))
            {
                draft.Names["by"] = ruler.Id;
                draft.Words["byTitle"] = office.Title;
                return ("Reign", draft.Year - office.FromYear + 1);
            }
        }

        return ("Founding", draft.Year - town.FoundedYear + 1);
    }

    // -----------------------------------------------------------------------
    // What became of it
    // -----------------------------------------------------------------------

    private static (PaperKeeper Keeper, EntityId At, EntityId By) Kept(WorldState world, PaperFacts facts, Draft draft, IRng rng)
    {
        EntityId sent = draft.SentTo;
        if (sent.IsNone && draft.To.Kind == EntityKind.Settlement) sent = draft.To;
        if (sent.IsNone && draft.To.Kind == EntityKind.Figure) sent = facts.Home(world.Figures[draft.To], draft.Year);
        if (sent.IsNone) sent = draft.Place;

        bool personal = draft.Kind is PaperKind.Letter or PaperKind.Will or PaperKind.Travel or PaperKind.Account;
        EntityId owner = draft.Kind == PaperKind.Letter ? draft.To : draft.Author;
        if (personal && owner.Kind == EntityKind.Figure && rng.Fork("family").Chance(0.55) && Heir(world, world.Figures[owner], rng) is { } heir)
        {
            EntityId home = world.ResidenceOf(heir);
            if (!home.IsNone && Folk(world, home)) return (PaperKeeper.Family, home, heir.Id);
        }

        if (world.Settlements[sent].StoodToTheEnd && Folk(world, sent))
        {
            foreach (HouseOfLetters house in world.HousesOfLetters)
                if (house.SettlementId == sent && Standing(world, house)) return (PaperKeeper.House, sent, house.Id);
            return (PaperKeeper.Town, sent, EntityId.None);
        }

        // Its town is empty. Half of what was kept there was carried to the seat of the realm.
        if (rng.Fork("carried").Chance(0.5))
        {
            foreach (HouseOfLetters house in world.HousesOfLetters)
            {
                if (Standing(world, house) && world.Settlements[house.SettlementId].CivilizationId == world.Settlements[sent].CivilizationId && Folk(world, house.SettlementId))
                    return (PaperKeeper.House, house.SettlementId, house.Id);
            }
        }

        return (PaperKeeper.Ruin, sent, EntityId.None);
    }

    private static bool Standing(WorldState world, HouseOfLetters house) =>
        house.IsStanding || (world.Settlements[house.SettlementId].EndedWithWorld && house.EndYear == world.EndYear);

    private static bool Folk(WorldState world, EntityId town) =>
        world.Config.Features.HasFlag(WorldFeatures.FreePeoples) || !Folklore.Written(world, world.Settlements[town]);

    /// <summary>Somebody of the last year who descends from that person.</summary>
    private static Figure? Heir(WorldState world, Figure from, IRng rng)
    {
        var line = new List<Figure> { from };
        var living = new List<Figure>();
        for (int i = 0; i < line.Count && i < 400; i++)
        {
            if ((line[i].IsAlive || line[i].DeathCause == DeathCause.WorldEnded) && line[i].AgeIn(world.EndYear) >= 16) living.Add(line[i]);
            foreach (EntityId child in line[i].ChildIds)
                if (world.Figures.Contains(child) && !line.Contains(world.Figures[child])) line.Add(world.Figures[child]);
        }

        living.RemoveAll(one => About(world, one.Id));
        return living.Count == 0 ? null : rng.Fork("heir").Pick(living);
    }

    /// <summary>What was done to it, which is something that happened to the place that kept it.</summary>
    private static (string? Name, int Event) DamageOf(
        WorldState world, PaperFacts facts, Draft draft, PaperKeeper keeper, EntityId at, EntityId by, int lines, IRng rng)
    {
        draft.Numbers["cut"] = rng.Fork("where").NextInt(1, Math.Max(2, lines - 1));
        if (keeper == PaperKeeper.Ruin)
        {
            double luck = rng.NextDouble();
            return luck < 0.5 ? (null, -1) : (luck < 0.75 ? "Damp" : "Torn", Last(EventKind.SettlementAbandoned));
        }

        if (keeper != PaperKeeper.Family)
        {
            foreach (HistoryEvent blow in facts.Blows(at))
            {
                if (blow.Year <= draft.Year + 1) continue;
                string? name = blow.Kind switch
                {
                    EventKind.TownBurned => "Burnt",
                    EventKind.SettlementSacked => "Torn",
                    EventKind.DisasterStruck when blow.DataValue("kind") is "a great flood" or "a storm off the sea" => "Damp",
                    _ => null,
                };
                if (name is not null && rng.Fork("blow", blow.Id).Chance(0.15)) return (name, blow.Id);
            }
        }

        int from = keeper == PaperKeeper.House ? Math.Max(draft.Year + 60, world.HousesOfLetters[by].FoundedYear + 1) : world.EndYear;
        if (from >= world.EndYear || !rng.Fork("copy").Chance(0.45)) return (null, -1);
        draft.Numbers["copied"] = rng.Fork("copied").NextInt(from, world.EndYear);
        return ("Copied", -1);

        int Last(EventKind kind)
        {
            int found = -1;
            foreach (HistoryEvent blow in facts.Blows(at))
                if (blow.Kind == kind) found = blow.Id;
            return found;
        }
    }
}
