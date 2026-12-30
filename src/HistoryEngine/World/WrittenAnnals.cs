using System.Globalization;
using System.Text;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Writes the annals of a town and the chronicle of a realm as somebody there could have written them (#425).</summary>
/// <remarks>
/// <para><b>The whole period, and only what mattered in it.</b> Up to ten facts: wars, reigns, famines, plagues, fires, and
/// the end of a town or a realm. A book kept elsewhere can tell the end of its own.
/// A birth or a journey stays in the world's own chronicle, and out of the book.</para>
///
/// <para><b>What the writer lived through is one thing, and what came before is another.</b> Each fact has its own
/// basis: memory for the years the writer can remember, then the papers of the town, or what people say.</para>
///
/// <para><b>A court has a side, a town has a grievance.</b> A chronicle may enlarge its victories, blame the enemy and
/// pass over a defeat. Annals are plainer, and remember who took the grain.</para>
///
/// <para><b>One ruler for another.</b> Somebody who was not there may give a deed to the ruler before or after. The
/// book does not know it.</para>
/// </remarks>
internal static class WrittenAnnals
{
    private const int FactsTold = 10;
    private const int FactsContinued = 5;

    /// <summary>How young somebody can be and still remember a year.</summary>
    private const int MemoryAge = 8;

    /// <summary>How near the change of ruler a deed must be to be given to the other one.</summary>
    private const int NearAReign = 8;

    /// <summary>A reign worth an entry of its own.</summary>
    private const int LongReign = 20;

    /// <summary>Fewer dead than this are not counted in a book.</summary>
    private const int DeadCounted = 5;

    private const int WorksNamed = 3;

    /// <summary>One thing that happened, before anybody tells it.</summary>
    /// <param name="Last">The latest year a careless writer could give it.</param>
    /// <param name="Order">Where it stands among the events.</param>
    /// <param name="Realm">Whose ruler it happened under, or none where the book does not say.</param>
    private sealed record Fact(
        int Year, int Last, int Order, double Weight, TomeEntryKind Sort, EntityId About, EntityId Realm, Action<Voice> Tell,
        Toll? Toll = null, int Dead = 0);

    private sealed record Reign(Figure Ruler, int Year, int Order);

    /// <summary>Who tells one fact, what they had to go on, and what they say.</summary>
    private sealed record Voice(LifeBasis Basis, bool Loyal, bool Inflated, IRng Rng, List<TomeSlip> Slips)
    {
        public List<string> Sentences { get; } = new();

        public List<EntityId> Named { get; } = new();

        public void Say(string sentence, params EntityId[] named)
        {
            Sentences.Add(sentence);
            Named.AddRange(named);
        }

        /// <param name="ours">Whether the teller's own people died, and a loyal one makes the enemy worse for it.</param>
        public void Dead(int dead, EntityId about, bool ours = false)
        {
            if (dead < DeadCounted) return;
            if (Inflated)
            {
                dead = (int)(dead * Rng.Fork("count").NextDouble(1.2, 1.8));
                Slips.Add(new TomeSlip(TomeSlipKind.Number, WrittenLives.CauseOf(Basis), about));
            }

            if (ours && Loyal)
            {
                dead = (int)(dead * Rng.Fork("ours").NextDouble(1.3, 2.0));
                Slips.Add(new TomeSlip(TomeSlipKind.Number, TomeSlipCause.Loyalty, about));
            }

            Say(Tomes.Capital(WrittenWars.About(dead, Basis)) + " people died.");
        }
    }

    public static TomeContents Realm(
        WorldState world, Settlement town, Civilization realm, int year, IRng rng, double learning, BookHands hands)
    {
        IRng account = rng.Fork("chronicle");
        var refs = new List<EntityId> { realm.Id };
        string founding = realm.Name + " was founded in " + Number(realm.FoundedYear) + ".";
        if (!realm.CurrentRulerId.IsNone)
        {
            refs.Add(realm.CurrentRulerId);
            founding += " At the writing of this chronicle its ruler was " + world.NameOf(realm.CurrentRulerId) + ".";
        }

        return Bind(
            world, town, TomeContentKind.RealmChronicle, realm.Id, realm.FoundedYear, year, account, learning, hands,
            TakesASide(account, learning),
            new List<TomeSection> { Tomes.Section("The realm", founding, refs) },
            "No event beyond the realm's founding was recorded.");
    }

    public static TomeContents Town(
        WorldState world, Settlement town, Civilization realm, int year, IRng rng, double learning, BookHands hands)
    {
        string founding = town.Name + " was founded in " + Number(town.FoundedYear) + " by " + realm.Name
            + " in " + world.NameOf(town.RegionId) + ".";
        string character = "At the writing of these annals it was a " + town.Tier.ToString().ToLowerInvariant() + " of "
            + town.Population.ToString("N0", CultureInfo.InvariantCulture) + " people, known for "
            + Specializations.Label(town.Specialization) + ".";
        var refs = new List<EntityId> { town.Id, realm.Id };
        if (!town.ReligionId.IsNone && world.Religions.Contains(town.ReligionId))
        {
            character += " Its people followed the " + world.NameOf(town.ReligionId) + ".";
            refs.Add(town.ReligionId);
        }

        return Bind(
            world, town, TomeContentKind.Annals, town.Id, town.FoundedYear, year, rng.Fork("annals"), learning, hands,
            loyal: false,
            new List<TomeSection>
            {
                Tomes.Section("Foundation", founding, new[] { town.Id, realm.Id, town.RegionId }),
                Tomes.Section("The place", character, refs),
            },
            "No event beyond the settlement's founding was recorded.");
    }

    /// <summary>What a later hand adds to one of these books, or null where nothing at all has happened since.</summary>
    public static TomeSection? Continue(
        WorldState world, Settlement town, TomeContents contents, int since, int year, IRng rng, double learning, Figure? patron)
    {
        if (!world.Chronicle.Events.Any(entry =>
            entry.Year > since && entry.Year <= year && entry.References().Contains(contents.SubjectId)))
        {
            return null;
        }

        IRng account = rng.Fork("continuation");
        bool court = contents.Kind == TomeContentKind.RealmChronicle;
        LifeBasis older = Sources(world, town, contents.SubjectId, year, out _, out _);
        (string text, List<EntityId> refs, List<TomeSlip> slips, _, List<TomeEntry> entries) = Entries(
            world, town, contents.Kind, contents.SubjectId, since, year, account, learning, patron, older,
            court && TakesASide(account, learning), FactsContinued);
        contents.Slips = contents.Slips.Concat(slips).ToList();
        refs.Insert(0, contents.SubjectId);
        return Tomes.Section(
            "Continuation, " + Number(year),
            text.Length > 0 ? text : "Nothing of note is entered for these years.",
            refs) with { Year = year, Entries = entries };
    }

    private static TomeContents Bind(
        WorldState world,
        Settlement town,
        TomeContentKind kind,
        EntityId subject,
        int founded,
        int year,
        IRng account,
        double learning,
        BookHands hands,
        bool loyal,
        List<TomeSection> sections,
        string empty)
    {
        LifeBasis older = Sources(world, town, subject, year, out List<Artifact> works, out HouseOfLetters? house);
        (string text, List<EntityId> refs, List<TomeSlip> slips, bool witnessed, List<TomeEntry> entries) = Entries(
            world, town, kind, subject, founded - 1, year, account, learning, hands.Writer, older, loyal, FactsTold);
        refs.Insert(0, subject);
        sections.Add(Tomes.Section("Selected entries", text.Length > 0 ? text : empty, refs) with { Entries = entries });

        LifeBasis basis = witnessed ? LifeBasis.Witness : older;
        sections.Add(Closing(world, town, hands.Writer, founded, year, basis, works, house));
        return new TomeContents(kind, subject, EntityId.None, sections, year) { Basis = basis, Slips = slips };
    }

    /// <summary>What a town has of the years nobody there remembers: the papers of a house, books, or talk.</summary>
    private static LifeBasis Sources(
        WorldState world, Settlement town, EntityId subject, int year, out List<Artifact> works, out HouseOfLetters? house)
    {
        works = WrittenLives.WorksNaming(world, town, subject, year).Where(WrittenLives.IsRecord).ToList();
        house = HousesOfLetters.At(world, town.Id);
        return works.Count > 0 || house is not null ? LifeBasis.Record : LifeBasis.Hearsay;
    }

    private static TomeSection Closing(
        WorldState world,
        Settlement town,
        Figure? writer,
        int founded,
        int year,
        LifeBasis basis,
        List<Artifact> works,
        HouseOfLetters? house)
    {
        var text = new WrittenLives.Passage(town.Id, writer?.Id ?? EntityId.None);
        if (writer is not null && basis == LifeBasis.Witness)
        {
            text.Say("The writer, " + writer.FullName + ", lived through all of this and wrote from memory, at " + town.Name + ".");
            return text.Under("How this is known");
        }

        int from = writer is null ? year : Math.Max(founded, writer.BirthYear + MemoryAge);
        if (writer is null) text.Say("The name of whoever wrote this was not kept.");
        else if (from < year) text.Say("The writer, " + writer.FullName + ", remembered the years after " + Number(from) + ".");
        else text.Say("The writer was " + writer.FullName + ".");

        if (house is not null)
        {
            text.Say("The older years come from the papers of the " + world.NameOf(house.Id) + ", at " + town.Name + ".", house.Id);
        }

        if (works.Count > 0)
        {
            List<Artifact> read = works.Take(WorksNamed).ToList();
            text.Say(
                (house is null ? "The older years come from books kept at " : "There were also books kept at ")
                    + town.Name + ": "
                    + Tomes.Join(read.Select(work => "the " + work.Name).ToList())
                    + (works.Count > read.Count ? ", among others." : "."),
                read.Select(work => work.Id));
        }

        if (basis == LifeBasis.Hearsay)
        {
            text.Say("Nothing older was written down at " + town.Name + ", so the older years are told as people told them.");
        }

        return text.Under("How this is known");
    }

    /// <summary>Whether a chronicle is written for its realm. A learned hand does so less.</summary>
    private static bool TakesASide(IRng account, double learning) =>
        account.Fork("loyalty").Chance(DetMath.Clamp01(0.80 - (learning * 0.35)));

    // -----------------------------------------------------------------------
    // The entries
    // -----------------------------------------------------------------------

    private static (string Text, List<EntityId> Refs, List<TomeSlip> Slips, bool Witnessed, List<TomeEntry> Entries) Entries(
        WorldState world,
        Settlement town,
        TomeContentKind kind,
        EntityId subject,
        int since,
        int year,
        IRng account,
        double learning,
        Figure? writer,
        LifeBasis older,
        bool loyal,
        int most)
    {
        var reigns = new Dictionary<EntityId, List<Reign>>();
        List<Fact> facts = kind == TomeContentKind.RealmChronicle
            ? OfRealm(world, town, world.Civilizations[subject], since, year, reigns)
            : OfTown(world, town, since, year, reigns);

        var told = new List<(int Year, Fact Fact, Voice Voice)>();
        var slips = new List<TomeSlip>();
        bool witnessed = true;
        List<Fact> chosen = Choose(facts, most, year - since);
        (Fact Fact, Figure Ruler)? wrong = WrongRuler(chosen, reigns, BasisOf, account, learning, year);
        foreach (Fact fact in chosen)
        {
            LifeBasis basis = BasisOf(fact);
            witnessed &= basis == LifeBasis.Witness;
            IRng memory = account.Fork("fact", fact.Order);
            int age = year - fact.Year;

            int when = fact.Year;
            if (WrittenLives.Errs(memory.Fork("year"), basis, learning, age))
            {
                when = WrittenLives.Moved(memory, fact.Year, basis, since + 1, Math.Min(fact.Last, year));
            }

            if (when != fact.Year) slips.Add(new TomeSlip(TomeSlipKind.Year, WrittenLives.CauseOf(basis), fact.About));

            bool inflated = WrittenLives.Errs(memory.Fork("number"), basis, learning, age);
            var voice = new Voice(basis, loyal, inflated, memory, slips);
            fact.Tell(voice);
            told.Add((when, fact, voice));
        }

        var text = new StringBuilder();
        var where = new Dictionary<Fact, TomeEntryText>(ReferenceEqualityComparer.Instance);
        var refs = new List<EntityId>();
        int last = int.MinValue;
        EntityId named = EntityId.None;
        foreach ((int at, Fact fact, Voice voice) in told.OrderBy(one => one.Year).ThenBy(one => one.Fact.Order))
        {
            // A ruler is named once, and again only after somebody else. A wrong one is always named, or nobody could see it.
            Figure? real = RulerAt(fact, reigns);
            Figure? ruler = fact == wrong?.Fact ? wrong.Value.Ruler : real;
            if (fact.Sort is TomeEntryKind.Reign or TomeEntryKind.House)
            {
                named = voice.Named[0];
            }
            else if (ruler is not null && (ruler.Id != named || ruler != real))
            {
                named = ruler.Id;
                voice.Say(ruler.FullName + " ruled then.", ruler.Id);
                if (ruler != real) slips.Add(new TomeSlip(TomeSlipKind.Person, WrittenLives.CauseOf(voice.Basis), real!.Id, ruler.Id));
            }

            if (text.Length > 0) text.Append(' ');
            if (at != last) text.Append(Number(at)).Append(": ");
            last = at;
            string said = string.Join(" ", voice.Sentences);
            where[fact] = new TomeEntryText(at, text.Length, said.Length);
            text.Append(said);
            refs.AddRange(voice.Named);
        }

        List<TomeEntry> entries = Once(facts, where.ContainsKey)
            .Select(fact => Entry(fact) with { Told = where.TryGetValue(fact, out TomeEntryText? words) ? words : null })
            .ToList();
        return (text.ToString(), refs, slips, witnessed && (told.Count > 0 || writer is not null), entries);

        LifeBasis BasisOf(Fact fact) =>
            writer is not null && fact.Year >= writer.BirthYear + MemoryAge ? LifeBasis.Witness : older;
    }

    /// <summary>
    /// The facts in order. A new house and its first ruler are one coronation, so the one that is not told goes when both are there.
    /// </summary>
    private static IEnumerable<Fact> Once(List<Fact> facts, Func<Fact, bool> told) =>
        facts.Where(fact => told(fact) || !facts.Exists(other => other.Year == fact.Year && (fact.Sort, other.Sort) switch
            {
                (TomeEntryKind.House, TomeEntryKind.Reign) => true,
                (TomeEntryKind.Reign, TomeEntryKind.House) => told(other),
                _ => false,
            }))
            .OrderBy(fact => fact.Year).ThenBy(fact => fact.Order);

    private static TomeEntry Entry(Fact fact) => new(
        fact.Sort,
        fact.About,
        fact.Year,
        fact.Toll is { Years: > 1 } toll ? fact.Year + toll.Years - 1 : null,
        fact.Toll?.Towns.Count,
        (fact.Toll?.Dead ?? fact.Dead) is > 0 and int dead ? dead : null);

    /// <summary>What happened after the last passage of one of these books, up to the last year of the world (#209).</summary>
    public static IReadOnlyList<TomeEntry> After(WorldState world, TomeContents contents, int end)
    {
        int since = contents.Sections.Max(section => section.Year);
        if (since >= end) return Array.Empty<TomeEntry>();

        var reigns = new Dictionary<EntityId, List<Reign>>();
        List<Fact> facts = contents.Kind == TomeContentKind.RealmChronicle
            ? OfRealm(world, null, world.Civilizations[contents.SubjectId], since, end, reigns)
            : OfTown(world, world.Settlements[contents.SubjectId], since, end, reigns);
        return Once(facts, _ => false).Select(Entry).ToList();
    }

    /// <summary>Who ruled when something happened, or null where the throne was empty.</summary>
    private static Figure? RulerAt(Fact fact, Dictionary<EntityId, List<Reign>> reigns) =>
        fact.Realm.IsNone || !reigns.TryGetValue(fact.Realm, out List<Reign>? line)
        || line.FindLast(reign => reign.Order < fact.Order) is not { } reign
        || reign.Ruler.DeathYear < fact.Year ? null : reign.Ruler;

    /// <summary>
    /// The one deed this hand gives to the ruler before or after, if it gives any: the one nearest a change of ruler
    /// among those nobody remembered.
    /// </summary>
    private static (Fact Fact, Figure Ruler)? WrongRuler(
        List<Fact> facts, Dictionary<EntityId, List<Reign>> reigns, Func<Fact, LifeBasis> basisOf, IRng account, double learning, int year)
    {
        (Fact Fact, Figure Ruler)? found = null;
        int nearest = NearAReign + 1;
        foreach (Fact fact in facts.OrderBy(fact => fact.Order))
        {
            if (RulerAt(fact, reigns) is null || basisOf(fact) == LifeBasis.Witness) continue;

            List<Reign> line = reigns[fact.Realm];
            int at = line.FindLastIndex(reign => reign.Order < fact.Order);
            int before = at > 0 ? fact.Year - line[at].Year : int.MaxValue;
            int after = at + 1 < line.Count ? line[at + 1].Year - fact.Year : int.MaxValue;
            if (Math.Min(before, after) >= nearest) continue;

            nearest = Math.Min(before, after);
            found = (fact, line[before <= after ? at - 1 : at + 1].Ruler);
        }

        return found is { } wrong
            && WrittenLives.Errs(account.Fork("ruler"), basisOf(wrong.Fact), learning, year - wrong.Fact.Year) ? found : null;
    }

    /// <summary>The weightiest, spread over the years and not all of one sort.</summary>
    private static List<Fact> Choose(List<Fact> facts, int most, int period)
    {
        var left = new List<Fact>(facts);
        var chosen = new List<Fact>();
        int near = Math.Max(2, period / 15);
        while (chosen.Count < most && left.Count > 0)
        {
            int best = 0;
            double top = double.MinValue;
            for (int i = 0; i < left.Count; i++)
            {
                double weight = left[i].Weight;
                foreach (Fact one in chosen)
                {
                    if (one.Sort == left[i].Sort) weight *= one.About == left[i].About ? 0.55 : 0.75;
                    if (Math.Abs(one.Year - left[i].Year) < near) weight *= 0.7;
                }

                if (weight <= top) continue;
                top = weight;
                best = i;
            }

            chosen.Add(left[best]);
            left.RemoveAt(best);
        }

        return chosen;
    }

    // -----------------------------------------------------------------------
    // What happened to a realm
    // -----------------------------------------------------------------------

    private static List<Fact> OfRealm(
        WorldState world, Settlement? town, Civilization realm, int since, int year, Dictionary<EntityId, List<Reign>> reigns)
    {
        var facts = new List<Fact>();
        var line = new List<Reign>();
        reigns[realm.Id] = line;
        var plagues = new List<Toll>();
        var famines = new List<Toll>();
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        for (int i = 0; i < events.Count; i++)
        {
            HistoryEvent entry = events[i];
            if (entry.Year > year || (!entry.References().Contains(realm.Id) && !FellBeside(world, realm, entry))) continue;
            if (entry.Kind == EventKind.RulerCrowned && entry.Object == realm.Id) Crown(world, line, entry, i);
            if (entry.Year <= since) continue;

            // News of this year has reached the court, and not yet every town that writes about it.
            if (entry.Year == year && town is { IsCapital: false } && !entry.References().Contains(town.Id)) continue;

            int order = i;
            EntityId subject = entry.Subject;
            bool ours = entry.Object == realm.Id;
            string name = world.NameOf(subject);
            string other = world.NameOf(entry.Object);
            int lost = entry.Kind == EventKind.HordeStruck ? Value(entry, "dead") : Lost(entry);
            switch (entry.Kind)
            {
                case EventKind.WarDeclared when world.Wars.Contains(entry.Location):
                    War war = world.Wars[entry.Location];
                    Add(10, TomeEntryKind.War, war.Id, voice => Began(world, realm, war, year, voice), last: war.EndYear);
                    break;
                case EventKind.WarJoined when subject == realm.Id && world.Wars.Contains(entry.Object):
                    War joined = world.Wars[entry.Object];
                    EntityId friend = joined.IsAttacker(realm.Id) ? joined.AggressorId : joined.DefenderId;
                    EntityId foe = friend == joined.AggressorId ? joined.DefenderId : joined.AggressorId;
                    Add(6, TomeEntryKind.War, joined.Id, voice =>
                    {
                        voice.Say(
                            realm.Name + " joined " + world.NameOf(friend) + " in its war with " + world.NameOf(foe) + ".",
                            joined.Id, friend, foe);
                        Ended(world, realm, joined, year, voice);
                    }, last: joined.EndYear);
                    break;
                case EventKind.WarEnded when world.Wars.Contains(subject) && world.Wars[subject].StartYear <= since:
                    War over = world.Wars[subject];
                    EntityId enemy = over.IsAttacker(realm.Id) ? over.DefenderId : over.AggressorId;
                    Add(10, TomeEntryKind.War, over.Id, voice =>
                    {
                        voice.Say("The war with " + world.NameOf(enemy) + " was over.", over.Id, enemy);
                        Ended(world, realm, over, year, voice);
                    });
                    break;
                case EventKind.DynastyAscended:
                    EntityId first = entry.Extra is { Count: > 0 } ? entry.Extra[0] : EntityId.None;
                    if (!world.Figures.Contains(first)) break;
                    Add(6, TomeEntryKind.House, subject, voice => voice.Say(
                        world.NameOf(first) + " of the " + name + " took the throne.", first, subject), ruled: false);
                    break;
                case EventKind.RulerDeposed:
                    Add(7, TomeEntryKind.Deposed, subject, voice => voice.Say(name + " was driven from power.", subject), ruled: false);
                    break;
                case EventKind.CapitalMoved:
                    string seat = world.NameOf(entry.Location);
                    Add(8, TomeEntryKind.Seat, entry.Location, voice => voice.Say("The seat of government moved to " + seat + ".", entry.Location));
                    break;
                case EventKind.StateFaithChanged:
                    Add(8, TomeEntryKind.Faith, entry.Object, voice => voice.Say(name + " took the faith of the " + other + ".", subject, entry.Object));
                    break;
                case EventKind.RevoltBroke when ours:
                    HistoryEvent? end = Outcome(events, i, year);
                    Add(6, TomeEntryKind.Revolt, subject, voice => Rising(world, realm, entry, end, voice));
                    break;
                case EventKind.PlagueBegan or EventKind.PlagueSpread when ours:
                    Toll.Count(plagues, entry, i, entry.DataValue("name") ?? string.Empty, 8);
                    break;
                case EventKind.SettlementFamine when ours:
                    Toll.Count(famines, entry, i, string.Empty, 1);
                    break;
                case EventKind.DisasterStruck when ours && lost >= 20:
                    string kind = entry.DataValue("kind") ?? "calamity";
                    Add(2 + Heavy(lost), TomeEntryKind.Disaster, subject, voice =>
                    {
                        voice.Say(name + " was struck by " + kind + ".", subject);
                        voice.Dead(lost, subject);
                    });
                    break;
                case EventKind.TownBurned:
                    Add(3 + Heavy(lost), TomeEntryKind.Fire, subject, voice =>
                    {
                        voice.Say("A great fire burned " + name + ".", subject);
                        voice.Dead(lost, subject);
                    });
                    break;
                case EventKind.SettlementSacked when entry.Object != realm.Id:
                    Add(6 + Heavy(lost), TomeEntryKind.Sack, subject, voice =>
                    {
                        voice.Say(other + " sacked " + name + ".", entry.Object, subject);
                        voice.Dead(lost, subject, ours: true);
                    });
                    break;
                case EventKind.GrainLevied:
                    int villages = Value(entry, "villages");
                    Add(3, TomeEntryKind.Levy, entry.Object, voice => voice.Say(
                        "Grain was taken from " + Number(villages) + " towns and villages to feed " + other + ".", entry.Object));
                    break;
                case EventKind.HomageSworn:
                    Add(8, TomeEntryKind.Homage, subject == realm.Id ? entry.Object : subject, voice => voice.Say(
                        name + " swore homage to " + other + ".", subject, entry.Object));
                    break;
                case EventKind.VassalFreed:
                    Add(7, TomeEntryKind.Homage, subject == realm.Id ? entry.Object : subject, voice => voice.Say(
                        name + " no longer owed homage to " + other + ".", subject, entry.Object));
                    break;
                case EventKind.AllianceFormed:
                    Add(4, TomeEntryKind.Alliance, ours ? subject : entry.Object, voice => voice.Say(
                        name + " and " + other + " swore an alliance.", subject, entry.Object));
                    break;
                case EventKind.HordeStruck when ours:
                    bool beaten = entry.DataValue("voice") == "beaten";
                    Add(6, TomeEntryKind.Horde, subject, voice =>
                    {
                        voice.Say(beaten ? "A horde came to " + name + " and was beaten off." : "A horde plundered " + name + ".", subject);
                        if (!beaten) voice.Dead(Value(entry, "dead"), subject, ours: true);
                    });
                    break;
                case EventKind.HordePaid when subject == realm.Id:
                    Add(5, TomeEntryKind.Horde, realm.Id, voice => voice.Say(name + " paid a horde to be left alone.", subject));
                    break;
                case EventKind.SettlementFounded when ours && entry.Year > realm.FoundedYear:
                    Add(2, TomeEntryKind.Town, subject, voice => voice.Say(name + " was founded.", subject));
                    break;
                case EventKind.SettlementAbandoned when ours:
                    Add(3 + Heavy(Value(entry, "peakPopulation") / 5), TomeEntryKind.Abandoned, subject, voice =>
                        Left(entry, name + " was abandoned.", subject, voice));
                    break;
                case EventKind.CivilizationFell:
                    Add(subject == realm.Id ? 30 : 7, TomeEntryKind.Fallen, subject, voice =>
                    {
                        if (entry.Object.Kind == EntityKind.Civilization) voice.Say(name + " fell to " + other + ".", subject, entry.Object);
                        else voice.Say(name + " came to its end.", subject);
                    }, ruled: false);
                    break;
                case EventKind.SettlementPromoted when ours && entry.DataValue("tier") == "city":
                    Add(4, TomeEntryKind.Town, subject, voice => voice.Say(name + " grew into a city.", subject));
                    break;
            }

            void Add(double weight, TomeEntryKind sort, EntityId about, Action<Voice> tell, int? last = null, bool ruled = true) =>
                facts.Add(new Fact(entry.Year, last ?? year, order, weight, sort, about, ruled ? realm.Id : EntityId.None, tell, Dead: lost));
        }

        foreach (Toll plague in plagues)
        {
            if (plague.Dead < 20) continue;
            facts.Add(new Fact(plague.Year, year, plague.Order, 4 + Heavy(plague.Dead), TomeEntryKind.Plague, realm.Id, realm.Id, voice =>
            {
                voice.Say(
                    plague.Towns.Count == 1
                        ? "The " + plague.Name + " came to " + world.NameOf(plague.Towns[0]) + "."
                        : "The " + plague.Name + " came to " + Number(plague.Towns.Count) + " towns and villages.",
                    plague.Towns.Count == 1 ? plague.Towns[0] : EntityId.None);
                voice.Dead(plague.Dead, realm.Id);
            }, plague));
        }

        foreach (Toll famine in famines)
        {
            if (famine.Towns.Count < 2 && famine.Dead < 50) continue;
            facts.Add(new Fact(famine.Year, year, famine.Order, 3 + Heavy(famine.Dead), TomeEntryKind.Famine, realm.Id, realm.Id, voice =>
            {
                voice.Say(
                    famine.Towns.Count == 1
                        ? "The harvest failed at " + world.NameOf(famine.Towns[0]) + "."
                        : "The harvest failed in " + Number(famine.Towns.Count) + " towns and villages.",
                    famine.Towns.Count == 1 ? famine.Towns[0] : EntityId.None);
                if (famine.Years > 1) voice.Say("The hunger lasted " + Number(famine.Years) + " years.");
                voice.Dead(famine.Dead, realm.Id);
            }, famine));
        }

        for (int i = 0; i < line.Count; i++)
        {
            Figure ruler = line[i].Ruler;
            int from = line[i].Year;
            if (from <= since) continue;

            int years = i + 1 < line.Count ? Math.Min(line[i + 1].Year, ruler.DeathYear ?? int.MaxValue) - from : 0;
            if (years < LongReign)
            {
                if (facts.Exists(fact => fact.Sort == TomeEntryKind.House && fact.Year == from)) continue;
                facts.Add(new Fact(from, year, line[i].Order, 1.5, TomeEntryKind.Reign, ruler.Id, EntityId.None, voice => voice.Say(
                    ruler.FullName + " came to power.", ruler.Id)));
                continue;
            }

            facts.Add(new Fact(from, year, line[i].Order, 3 + (years / 12.0), TomeEntryKind.Reign, ruler.Id, EntityId.None, voice => voice.Say(
                ruler.FullName + " came to power, and ruled for " + Number(years) + " years.", ruler.Id)));
        }

        return facts;
    }

    /// <summary>Whether this is the end of a realm that was once in a war with this one, on either side.</summary>
    private static bool FellBeside(WorldState world, Civilization realm, HistoryEvent entry)
    {
        if (entry.Kind != EventKind.CivilizationFell) return false;
        foreach (War war in world.Wars)
        {
            if (war.StartYear <= entry.Year && war.Involves(realm.Id) && war.Involves(entry.Subject)) return true;
        }

        return false;
    }

    /// <summary>A town was given up, and where those who were left went.</summary>
    private static void Left(HistoryEvent entry, string end, EntityId town, Voice voice)
    {
        voice.Say(end, town);
        if (entry.DataValue("refuge") is { Length: > 0 } refuge) voice.Say("Those who were left went to " + refuge + ".");
    }

    private static void Began(WorldState world, Civilization realm, War war, int year, Voice voice)
    {
        EntityId enemy = war.IsAttacker(realm.Id) ? war.DefenderId : war.AggressorId;
        voice.Say("War broke out with " + world.NameOf(enemy) + ", " + Warfare.CauseLabel(war.Cause) + ".", war.Id, enemy);

        EntityId blamed = war.AggressorId;
        if (voice.Loyal && blamed == realm.Id)
        {
            blamed = enemy;
            voice.Slips.Add(new TomeSlip(TomeSlipKind.Culprit, TomeSlipCause.Loyalty, war.Id));
        }

        voice.Say("It was " + world.NameOf(blamed) + " that began it.", blamed);
        Ended(world, realm, war, year, voice);
    }

    private static void Ended(WorldState world, Civilization realm, War war, int year, Voice voice)
    {
        if (war.EndYear is not int end || end > year)
        {
            voice.Say("It was not over when this was written.");
            return;
        }

        bool attacked = war.IsAttacker(realm.Id);
        bool drawn = war.Outcome is not (WarOutcome.AggressorVictory or WarOutcome.DefenderVictory);
        bool won = war.Outcome == (attacked ? WarOutcome.AggressorVictory : WarOutcome.DefenderVictory);
        if (drawn)
        {
            voice.Say("It ended in " + Number(end) + " with neither side prevailing.");
        }
        else if (won)
        {
            voice.Say(realm.Name + " won it in " + Number(end) + ".");
            int theirs = attacked ? war.DefenderLosses : war.AttackerLosses;
            if (voice.Loyal && theirs >= DeadCounted)
            {
                theirs = (int)(theirs * voice.Rng.Fork("dead").NextDouble(1.3, 2.0));
                voice.Say("The enemy left " + WrittenWars.About(theirs, voice.Basis) + " dead.");
                voice.Slips.Add(new TomeSlip(TomeSlipKind.Number, TomeSlipCause.Loyalty, war.Id));
            }
        }
        else if (voice.Loyal)
        {
            voice.Say("It ended in " + Number(end) + ", and little need be said of how.");
            voice.Slips.Add(new TomeSlip(TomeSlipKind.Omission, TomeSlipCause.Loyalty, war.Id));
        }
        else
        {
            voice.Say(realm.Name + " lost it in " + Number(end) + ".");
        }
    }

    private static void Rising(WorldState world, Civilization realm, HistoryEvent rising, HistoryEvent? end, Voice voice)
    {
        string name = world.NameOf(rising.Subject);
        voice.Say(
            voice.Loyal ? name + " forgot what it owed and rose in revolt." : name + " rose in revolt.", rising.Subject);
        if (end is null) return;

        if (end.Kind == EventKind.RevoltCrushed)
        {
            voice.Say("The rising was put down.");
            voice.Dead(Lost(end), rising.Subject);
        }
        else if (voice.Loyal)
        {
            voice.Slips.Add(new TomeSlip(TomeSlipKind.Omission, TomeSlipCause.Loyalty, rising.Subject));
        }
        else
        {
            voice.Say(end.Kind == EventKind.RevoltUsurped ? "It brought down the ruler." : realm.Name + " lost the town.");
        }
    }

    // -----------------------------------------------------------------------
    // What happened to a town
    // -----------------------------------------------------------------------

    private static List<Fact> OfTown(
        WorldState world, Settlement town, int since, int year, Dictionary<EntityId, List<Reign>> reigns)
    {
        var facts = new List<Fact>();
        var famines = new List<Toll>();
        EntityId owner = town.FoundedBy;
        var lords = new HashSet<EntityId> { owner };
        EntityId id = town.Id;
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        for (int i = 0; i < events.Count; i++)
        {
            HistoryEvent entry = events[i];
            if (entry.Year > year) continue;
            if (entry.Kind == EventKind.RulerCrowned && entry.Object.Kind == EntityKind.Civilization)
            {
                if (!reigns.TryGetValue(entry.Object, out List<Reign>? line)) reigns[entry.Object] = line = new List<Reign>();
                Crown(world, line, entry, i);
                continue;
            }

            bool levied = entry.Kind == EventKind.GrainLevied && entry.Subject == owner && entry.Object != id;
            // A region outlives its towns: what became of it before this one stood there is the past of another town.
            bool ceded = entry.Kind == EventKind.RegionCeded && entry.Year >= town.FoundedYear
                && (entry.Location == id || entry.Subject == town.RegionId);
            bool took = entry.Kind == EventKind.SettlementAbandoned && entry.Subject != id && entry.DataValue("refuge") == town.Name;
            bool fell = entry.Kind == EventKind.CivilizationFell && lords.Contains(entry.Subject);
            if (!levied && !ceded && !took && !fell && !entry.References().Contains(id)) continue;

            int order = i;
            bool here = entry.Subject == id;
            EntityId held = owner;
            EntityId actor = entry.Object;
            string other = world.NameOf(actor);
            int lost = entry.Kind == EventKind.HordeStruck ? Value(entry, "dead") : Lost(entry);
            if (ceded || (here && entry.Kind == EventKind.RevoltPrevailed && entry.Location.Kind == EntityKind.Civilization))
            {
                owner = ceded ? actor : entry.Location;
                lords.Add(owner);
            }

            if (entry.Year <= since) continue;
            switch (entry.Kind)
            {
                case EventKind.GrainLevied when levied:
                    int villages = Value(entry, "villages");
                    Add(5, TomeEntryKind.Levy, actor, voice => voice.Say(
                        world.NameOf(held) + " took grain from " + Number(villages) + " towns and villages, as if only "
                            + other + " had to eat.", held, actor));
                    break;
                case EventKind.RegionCeded when actor != held:
                    Add(8, TomeEntryKind.Lord, actor, voice => voice.Say("The town passed to " + other + ", and nobody here was asked.", actor));
                    break;
                case EventKind.CapitalMoved when entry.Location == id:
                    Add(9, TomeEntryKind.Seat, id, voice => voice.Say("The seat of government came to the town."));
                    break;
                case EventKind.SettlementSacked when here:
                    Add(9 + Heavy(lost), TomeEntryKind.Sack, actor, voice =>
                    {
                        voice.Say(other + " sacked the town.", actor);
                        voice.Dead(lost, id);
                    });
                    break;
                case EventKind.SettlementOccupied when here:
                    Add(7, TomeEntryKind.Sack, actor, voice => voice.Say(other + " took the town and held it under arms.", actor));
                    break;
                case EventKind.SettlementRestored when here:
                    string back = world.NameOf(entry.Location);
                    Add(6, TomeEntryKind.Sack, entry.Location, voice => voice.Say("The town was given back to " + back + ".", entry.Location));
                    break;
                case EventKind.SiegeLifted when entry.Location == id:
                    Add(6, TomeEntryKind.Siege, entry.Subject, voice => voice.Say(
                        other + " laid siege to the town and did not take it.", entry.Subject, actor));
                    break;
                case EventKind.SettlementFamine when here:
                    // Bad harvests that follow each other are one hunger, under whoever ruled when it began.
                    int hungers = famines.Count;
                    Toll.Count(famines, entry, i, string.Empty, 1);
                    if (famines.Count == hungers) break;

                    Toll famine = famines[^1];
                    Add(5, TomeEntryKind.Famine, id, voice =>
                    {
                        voice.Say("The harvest failed.");
                        if (famine.Years > 1) voice.Say("The hunger lasted " + Number(famine.Years) + " years.");
                        voice.Dead(famine.Dead, id);
                    });
                    break;
                case EventKind.PlagueBegan or EventKind.PlagueSpread when here && lost >= DeadCounted:
                    string plague = entry.DataValue("name") ?? "plague";
                    Add(5 + Heavy(lost), TomeEntryKind.Plague, id, voice =>
                    {
                        voice.Say("The " + plague + " came to the town.");
                        voice.Dead(lost, id);
                    });
                    break;
                case EventKind.DisasterStruck when here:
                    string kind = entry.DataValue("kind") ?? "calamity";
                    Add(4 + Heavy(lost), TomeEntryKind.Disaster, id, voice =>
                    {
                        voice.Say("The town was struck by " + kind + ".");
                        voice.Dead(lost, id);
                    });
                    break;
                case EventKind.TownBurned when here:
                    Add(7 + Heavy(lost), TomeEntryKind.Fire, id, voice =>
                    {
                        voice.Say("A great fire burned the town.");
                        voice.Dead(lost, id);
                    });
                    break;
                case EventKind.RevoltBroke when here:
                    HistoryEvent? end = Outcome(events, i, year);
                    Add(8, TomeEntryKind.Revolt, actor, voice =>
                    {
                        voice.Say("The town rose in revolt against " + other + ".", actor);
                        if (end is null) return;
                        voice.Say(end.Kind switch
                        {
                            EventKind.RevoltCrushed => "The rising was put down.",
                            EventKind.RevoltUsurped => "It brought down the ruler.",
                            _ => "The town was rid of " + other + ".",
                        });
                        voice.Dead(Lost(end), id);
                    });
                    break;
                case EventKind.SettlementAbandoned when here:
                    Add(30, TomeEntryKind.Abandoned, id, voice => Left(entry, "The town was abandoned.", id, voice));
                    break;
                case EventKind.SettlementAbandoned when took:
                    string gone = world.NameOf(entry.Subject);
                    Add(4, TomeEntryKind.Abandoned, entry.Subject, voice => voice.Say(
                        gone + " was abandoned, and those who were left came here.", entry.Subject));
                    break;
                case EventKind.CivilizationFell when fell:
                    string lord = world.NameOf(entry.Subject);
                    Add(9, TomeEntryKind.Fallen, entry.Subject, voice => voice.Say(
                        lord + ", which had held the town, was no more.", entry.Subject));
                    break;
                case EventKind.SettlementFortified when here:
                    Add(6, TomeEntryKind.Walls, id, voice => voice.Say("Walls were raised around the town."));
                    break;
                case EventKind.SettlementPromoted when here && entry.DataValue("tier") is "town" or "city":
                    string tier = entry.DataValue("tier")!;
                    Add(4, TomeEntryKind.Growth, id, voice => voice.Say("The place had grown into a " + tier + "."));
                    break;
                case EventKind.ReligionAdopted when here:
                    Add(4, TomeEntryKind.Faith, actor, voice => voice.Say("The people here took the faith of the " + other + ".", actor));
                    break;
                case EventKind.HouseOfLettersFounded or EventKind.HouseOfLettersLost when entry.Location == id:
                    string house = world.NameOf(entry.Subject);
                    bool founded = entry.Kind == EventKind.HouseOfLettersFounded;
                    Add(5, TomeEntryKind.Letters, entry.Subject, voice => voice.Say(
                        "The " + house + (founded ? " was founded in the town." : " was lost, and its books with it."), entry.Subject));
                    break;
                case EventKind.RoadBuilt:
                    EntityId far = actor == id ? entry.Location : actor;
                    Add(2, TomeEntryKind.Road, far, voice => voice.Say("A road was cut to " + world.NameOf(far) + ".", far));
                    break;
                case EventKind.HolySiteFounded:
                    string site = world.NameOf(entry.Subject);
                    Add(3, TomeEntryKind.Faith, entry.Subject, voice => voice.Say(site + " was raised for the " + other + ".", entry.Subject, actor));
                    break;
                case EventKind.HordeStruck when here:
                    bool beaten = entry.DataValue("voice") == "beaten";
                    Add(8, TomeEntryKind.Horde, id, voice =>
                    {
                        voice.Say(beaten ? "A horde came to the town and was beaten off." : "A horde plundered the town.");
                        if (!beaten) voice.Dead(Value(entry, "dead"), id);
                    });
                    break;
            }

            void Add(double weight, TomeEntryKind sort, EntityId about, Action<Voice> tell) =>
                facts.Add(new Fact(entry.Year, year, order, weight, sort, about, held, tell, Dead: lost));
        }

        return facts;
    }

    // -----------------------------------------------------------------------
    // Reading the events
    // -----------------------------------------------------------------------

    /// <summary>One plague or one bad harvest, over every town of a realm it came to.</summary>
    private sealed class Toll
    {
        public string Name { get; private init; } = string.Empty;

        public int Year { get; private init; }

        public int Order { get; private init; }

        public int Dead { get; private set; }

        public List<EntityId> Towns { get; } = new();

        private int Latest { get; set; }

        public int Years => Latest - Year + 1;

        /// <param name="apart">How many quiet years still belong to the same one.</param>
        public static void Count(List<Toll> tolls, HistoryEvent entry, int order, string name, int apart)
        {
            Toll? toll = tolls.FindLast(one => one.Name == name && entry.Year - one.Latest <= apart);
            if (toll is null) tolls.Add(toll = new Toll { Name = name, Year = entry.Year, Order = order });

            toll.Latest = entry.Year;
            toll.Dead += Lost(entry);
            if (!toll.Towns.Contains(entry.Subject)) toll.Towns.Add(entry.Subject);
        }
    }

    private static void Crown(WorldState world, List<Reign> line, HistoryEvent entry, int order)
    {
        if (!world.Figures.Contains(entry.Subject) || (line.Count > 0 && line[^1].Ruler.Id == entry.Subject)) return;
        line.Add(new Reign(world.Figures[entry.Subject], entry.Year, order));
    }

    /// <summary>How a rising ended, where it had by this year.</summary>
    private static HistoryEvent? Outcome(IReadOnlyList<HistoryEvent> events, int from, int year)
    {
        for (int i = from + 1; i < events.Count && events[i].Year <= year; i++)
        {
            if (events[i].Subject != events[from].Subject) continue;
            if (events[i].Kind == EventKind.RevoltBroke) return null;
            if (events[i].Kind is EventKind.RevoltCrushed or EventKind.RevoltPrevailed or EventKind.RevoltUsurped) return events[i];
        }

        return null;
    }

    private static double Heavy(int dead) => dead switch { >= 1000 => 4, >= 300 => 3, >= 100 => 2, >= 30 => 1, _ => 0 };

    private static int Lost(HistoryEvent entry) => Value(entry, "lost");

    private static int Value(HistoryEvent entry, string key) =>
        int.TryParse(entry.DataValue(key), NumberStyles.AllowThousands, CultureInfo.InvariantCulture, out int value) ? value : 0;

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
