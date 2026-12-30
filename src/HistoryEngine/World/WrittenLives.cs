using System.Globalization;
using HistoryEngine.Biography;
using HistoryEngine.Biography.Evidence;
using HistoryEngine.Biography.Interpretation;
using HistoryEngine.Biography.Selection;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Who wrote a book and who asked for it. Either may be nobody the record knows.</summary>
internal readonly record struct BookHands(Figure? Writer, Figure? Patron);

/// <summary>What one account of a life holds, settled before a word of it is written.</summary>
/// <remarks>
/// Everything a scribe can get wrong is wrong here already: the years are the years told and the
/// motive is the one told. The prose only reads it. The few facts a later retelling starts from
/// (#239) are taken from here too, and not read back out of the sentences.
/// </remarks>
internal sealed record LifeTelling(
    LifeBasis Basis,
    LifeMotive? Motive,
    IReadOnlyList<FigureUndertaking> Vows,
    IReadOnlyList<LifeMoment> Turns,
    IReadOnlyList<EntityId> Friends,
    IReadOnlyList<EntityId> Teachers,
    IReadOnlyList<EntityId> Pupils,
    IReadOnlyList<TomeSlip> Slips);

/// <summary>Writes the life of a person as somebody of their world could have written it (#238).</summary>
/// <remarks>
/// <para><b>What the writer had to go on decides the book.</b> A daughter remembers four turns of a
/// life and gets few of them wrong. A scribe with two old books finds two. Somebody with neither
/// repeats the one thing people still say, and admits that little was known. A thin book is a true
/// picture of a town that kept nothing.</para>
///
/// <para><b>Nothing secret.</b> The turns come from the chronicle and the themes from evidence
/// filtered by <see cref="PublicRecord"/>, so no book can tell of a plot nobody found out.</para>
///
/// <para>Each sentence is one plain template with names in it. The viewer translates books by
/// matching those templates, so a sentence built from pieces would stay in English.</para>
/// </remarks>
internal static class WrittenLives
{
    /// <summary>How young somebody can be and still remember a person as a witness.</summary>
    private const int MemoryAge = 8;

    /// <summary>Works a writer names among those they read. The rest would be a catalogue.</summary>
    private const int WorksNamed = 3;

    private const int OfficesNamed = 5;

    private const int SharedChildhood = 12;

    private const int ChildrenNamed = 6;

    /// <summary>The weight from which a deed is talked about by people who never met whoever did it.</summary>
    private const double TalkedAbout = 0.60;

    public static TomeContents Compose(
        WorldState world,
        Settlement town,
        Figure figure,
        int year,
        IRng rng,
        double learning,
        BookHands hands)
    {
        IRng life = rng.Fork("life");
        PublicRecord known = PublicRecord.Of(world, figure, year);
        List<Artifact> works = WorksNaming(world, town, figure.Id, year);
        LifeBasis basis = Basis(figure, year, hands, works);

        var context = new BiographyContext(
            figure,
            BiographyContext.StandingYear(figure, year),
            world.NameOf,
            id => world.Figures.Contains(id) ? world.Figures[id].Sex : null,
            known.Events
                .Where(entry => entry.Kind == EventKind.OccupationTaken && entry.Subject == figure.Id)
                .Select(entry => entry.Year)
                .ToList(),
            known);
        IReadOnlyList<BiographyInterpretation> themes = InterpretationSelector.Select(
            InterpretationEngine.Evaluate(context, EvidenceExtractor.Extract(context), InclinationRules.All),
            maxCount: 4);

        LifeTelling telling = Plan(Pronouns.Of(figure));
        LifeTold told = Told(world, figure, telling, year);

        // Somebody who writes of themselves says "I". What is kept for a later retelling does not.
        bool own = hands.Writer?.Id == figure.Id;
        Pronouns p = own ? Pronouns.Own : Pronouns.Of(figure);
        if (own) telling = Plan(p);

        var sections = new List<TomeSection>();
        Add(sections, "Origins", Origins(world, figure, p, known, year, basis));
        Add(sections, "What they wanted", Wants(figure, p, telling, year));
        Add(sections, "Turning points", Turns(telling));
        Add(sections, "The people around them", People(world, figure, p, known, telling, year));
        Add(sections, "Offices and standing", Standing(world, figure, p, known, themes, telling, year));
        Add(sections, "How this is known", Closing(world, town, figure, year, hands, basis, works));

        return new TomeContents(TomeContentKind.Biography, figure.Id, EntityId.None, sections, year)
        {
            Basis = basis,
            Told = told,
            Slips = telling.Slips,
        };

        LifeTelling Plan(Pronouns voice) =>
            WrittenLives.Plan(world, context, known, themes, basis, year, life, learning, voice);
    }

    /// <summary>What this account leaves with its reader: its weightiest turn, and one of each other thing.</summary>
    private static LifeTold Told(WorldState world, Figure figure, LifeTelling telling, int year)
    {
        LifeMoment? turn = telling.Turns
            .OrderByDescending(moment => moment.Weight)
            .ThenBy(moment => moment.Order)
            .FirstOrDefault();
        EntityId companion = telling.Friends
            .Concat(telling.Teachers)
            .Concat(telling.Pupils)
            .Concat(Existing(world, figure.SpouseIds, year))
            .FirstOrDefault(EntityId.None);
        return new LifeTold(
            turn is null ? null : new ToldFact(turn.Clause, turn.References, turn.Year),
            telling.Motive is { } motive ? new ToldFact(motive.Wanted, motive.References) : null,
            companion,
            Death(figure, year, telling.Basis == LifeBasis.Hearsay) is { } death
                ? new ToldFact(death, Array.Empty<EntityId>(), figure.DeathYear)
                : null);
    }

    // -----------------------------------------------------------------------
    // What the writer had to go on
    // -----------------------------------------------------------------------

    internal static LifeBasis Basis(Figure figure, int year, BookHands hands, List<Artifact> works)
    {
        if (hands.Writer is { } writer
            && (writer.Id == figure.Id
                || (hands.Patron?.Id == figure.Id && figure.IsAlive)
                || (Overlapped(writer, figure, year) && Tie(writer, figure) is not null)))
        {
            return LifeBasis.Witness;
        }

        return works.Exists(IsRecord) ? LifeBasis.Record : LifeBasis.Hearsay;
    }

    /// <summary>
    /// Whether a work tells a later writer anything. A tale does not, nor a life that was itself hearsay:
    /// whoever reads one knows what people said, and no more.
    /// </summary>
    internal static bool IsRecord(Artifact work) =>
        work.TomeContents is { Kind: not TomeContentKind.Legend, Basis: not LifeBasis.Hearsay };

    /// <summary>Whether the writer was old enough to remember them. Blood alone is no memory.</summary>
    private static bool Overlapped(Figure writer, Figure figure, int year) =>
        writer.AgeIn(figure.DeathYear is int death && death <= year ? death : year) >= MemoryAge;

    /// <summary>Why somebody with this to go on gets a thing wrong.</summary>
    internal static TomeSlipCause CauseOf(LifeBasis basis) => basis switch
    {
        LifeBasis.Witness => TomeSlipCause.Memory,
        LifeBasis.Record => TomeSlipCause.Copying,
        _ => TomeSlipCause.Retelling,
    };

    /// <summary>What the writer was to the person, or null where they were nothing anybody knew of.</summary>
    /// <remarks>
    /// A shared conspiracy is a tie too, and is passed over: a book does not say how its writer came
    /// to know somebody that way.
    /// </remarks>
    private static string? Tie(Figure writer, Figure figure)
    {
        if (LifeStories.BondTo(writer, figure.Id) is not { } bond) return null;

        bool woman = writer.Sex == Sex.Female;
        BondKind kinds = bond.Kinds;
        if ((kinds & BondKind.Spouse) != 0) return woman ? "wife" : "husband";
        if ((kinds & BondKind.Child) != 0) return woman ? "daughter" : "son";
        if ((kinds & BondKind.Parent) != 0) return woman ? "mother" : "father";
        if ((kinds & BondKind.Sibling) != 0) return woman ? "sister" : "brother";
        if ((kinds & BondKind.Ward) != 0) return "ward";
        if ((kinds & BondKind.Guardian) != 0) return "guardian";
        if ((kinds & BondKind.Kin) != 0) return "relative";
        if ((kinds & BondKind.Friend) != 0) return "friend";
        if ((kinds & BondKind.Apprentice) != 0) return "pupil";
        if ((kinds & BondKind.Mentor) != 0) return "teacher";
        if ((kinds & BondKind.Client) != 0) return "client";
        if ((kinds & BondKind.Patron) != 0) return "patron";
        if ((kinds & BondKind.Companion) != 0) return "companion";
        if ((kinds & (BondKind.Rival | BondKind.Enemy)) != 0) return "enemy";
        return null;
    }

    /// <summary>The books and copies a town keeps that name somebody, in the order they were written.</summary>
    internal static List<Artifact> WorksNaming(WorldState world, Settlement town, EntityId id, int year)
    {
        var works = new List<Artifact>();
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is not { } contents || artifact.CreatedYear > year) continue;

            bool kept = (artifact.IsExtant && artifact.HolderId == town.Id)
                || contents.Copies.Exists(copy => copy.SettlementId == town.Id && copy.SurvivedTo(year));
            if (!kept) continue;

            if (contents.SubjectId == id
                || contents.Sections.Exists(section => section.References.Contains(id)))
            {
                works.Add(artifact);
            }
        }

        return works;
    }

    // -----------------------------------------------------------------------
    // What is told, and what is told wrong
    // -----------------------------------------------------------------------

    private static LifeTelling Plan(
        WorldState world,
        BiographyContext context,
        PublicRecord known,
        IReadOnlyList<BiographyInterpretation> themes,
        LifeBasis basis,
        int year,
        IRng life,
        double learning,
        Pronouns p)
    {
        Figure figure = context.Figure;
        int count = basis switch { LifeBasis.Witness => 4, LifeBasis.Record => 2, _ => 1 };
        int last = context.Year;
        var slips = new List<TomeSlip>();
        TomeSlipCause cause = CauseOf(basis);

        List<FigureUndertaking> vows = Vows(figure, known).Take(count / 2).ToList();
        List<LifeMoment> moments = LifeMoments.Of(world, figure, known, p)
            .Where(moment => !vows.Exists(vow => Keeps(moment, vow, year)))
            .ToList();

        var turns = new List<LifeMoment>();
        foreach (LifeMoment moment in LifeMoments.Choose(moments, count))
        {
            IRng memory = life.Fork("turn", moment.Order);
            bool listed = moment.Dated && basis != LifeBasis.Hearsay;
            int told = !listed && Errs(memory, basis, learning, year - moment.Year)
                ? Moved(memory, moment.Year, basis, Math.Max(1, figure.BirthYear), last)
                : moment.Year;
            if (told != moment.Year) slips.Add(new TomeSlip(TomeSlipKind.Year, cause, moment.References.FirstOrDefault(figure.Id)));
            turns.Add(moment with { Year = told });
        }

        // One deed of somebody they are taken for. It takes the place of the lightest turn where the book has no room.
        IRng mistaken = life.Fork("person");
        if (basis != LifeBasis.Witness
            && TakenFor(world, figure, last, p) is { } mistake
            && Errs(mistaken, basis, learning, year - mistake.Deed.Year))
        {
            if (turns.Count >= count) turns.Remove(turns.MinBy(moment => moment.Weight)!);
            turns.Add(mistake.Deed);
            slips.Add(new TomeSlip(TomeSlipKind.Person, cause, mistake.Other.Id, figure.Id));
        }

        turns = turns.OrderBy(moment => moment.Year).ThenBy(moment => moment.Order).ToList();

        int age = year - last;
        List<LifeMotive> motives = LifeMotives.Of(world, context, themes, p);
        LifeMotive? motive = motives.Count == 0 ? null : motives[0];
        IRng guess = life.Fork("motive");
        if (motives.Count > 1 && Errs(guess, basis, learning, age))
        {
            motive = motives[guess.Fork("other").NextInt(1, motives.Count)];
            slips.Add(new TomeSlip(TomeSlipKind.Motive, cause, figure.Id));
        }

        List<EntityId> friends = Friends(figure, known, year);
        List<EntityId> teachers = Taught(figure, year, teachers: true);
        List<EntityId> pupils = Taught(figure, year, teachers: false);

        int named = basis switch { LifeBasis.Witness => 3, LifeBasis.Record => 1, _ => 0 };

        // One of the people around them drops out of the account. It is a slip only where the book would have named them.
        IRng forgotten = life.Fork("companion");
        int companions = friends.Count + teachers.Count + pupils.Count;
        if (companions > 0 && Errs(forgotten, basis, learning, age))
        {
            int gone = forgotten.Fork("who").NextInt(companions);
            (List<EntityId> circle, int at) = gone < friends.Count ? (friends, gone)
                : gone < friends.Count + teachers.Count ? (teachers, gone - friends.Count)
                : (pupils, gone - friends.Count - teachers.Count);
            if (at < named) slips.Add(new TomeSlip(TomeSlipKind.Omission, cause, circle[at]));
            circle.RemoveAt(at);
        }

        return new LifeTelling(
            basis,
            motive,
            vows,
            turns,
            friends.Take(named).ToList(),
            teachers.Take(named).ToList(),
            pupils.Take(named).ToList(),
            slips);
    }

    /// <summary>
    /// The weightiest deed that a writer who never met this person could give them by mistake, and whose it was: the
    /// ruler before or after them, or somebody of the same name in the same realm.
    /// </summary>
    /// <remarks>
    /// Only a deed a town would talk about, from years when this person was grown. A death in the family, a crown
    /// or a house that bears another name is not taken for somebody else's.
    /// </remarks>
    private static (Figure Other, LifeMoment Deed)? TakenFor(WorldState world, Figure figure, int last, Pronouns p)
    {
        (Figure Other, LifeMoment Deed)? found = null;
        int grown = figure.BirthYear + Succession.MajorityAge;
        foreach (Figure other in Neighbours(world, figure, last))
        {
            foreach (LifeMoment deed in LifeMoments.Of(world, other, PublicRecord.Of(world, other, last), p))
            {
                if (deed.Weight < TalkedAbout || deed.Year < grown || deed.Year > last || deed.Dated || deed.References.Contains(figure.Id)) continue;
                if (deed.References.Any(id => id.Kind == EntityKind.Dynasty)) continue;
                if (deed.Kind is not (MomentKind.War or MomentKind.Faith or MomentKind.House or MomentKind.Quarrel
                    or MomentKind.Craft or MomentKind.Sky or MomentKind.Treasure)) continue;
                if (found is null || deed.Weight > found.Value.Deed.Weight) found = (other, deed);
            }
        }

        return found;
    }

    private static List<Figure> Neighbours(WorldState world, Figure figure, int last)
    {
        var others = new List<Figure>();
        foreach (Civilization realm in world.Civilizations)
        {
            int at = realm.RulerIds.IndexOf(figure.Id);
            if (at < 0) continue;
            if (at > 0) Add(realm.RulerIds[at - 1]);
            if (at + 1 < realm.RulerIds.Count) Add(realm.RulerIds[at + 1]);
        }

        foreach (Figure other in world.Figures)
        {
            if (other.Name == figure.Name && other.CivilizationId == figure.CivilizationId) Add(other.Id);
        }

        return others;

        void Add(EntityId id)
        {
            if (!world.Figures.Contains(id) || id == figure.Id) return;
            Figure other = world.Figures[id];
            if (other.BirthYear + Succession.MajorityAge <= last && !others.Contains(other)) others.Add(other);
        }
    }

    /// <summary>The vows this person took aloud: a pilgrimage for the dead, or revenge.</summary>
    private static IEnumerable<FigureUndertaking> Vows(Figure figure, PublicRecord known) =>
        figure.Undertakings.Where(goal =>
            goal.Kind is UndertakingKind.Pilgrimage or UndertakingKind.Revenge
            && known.Events.Any(entry =>
                entry.Kind == EventKind.UndertakingStarted
                && entry.Subject == figure.Id
                && entry.Year == goal.StartYear
                && entry.DataValue("objective") == goal.Objective));

    /// <summary>Whether a journey is the keeping of a vow the book has already told.</summary>
    private static bool Keeps(LifeMoment moment, FigureUndertaking vow, int year) =>
        moment.Kind == MomentKind.Road
        && moment.Year >= vow.StartYear
        && moment.Year <= (vow.EndYear ?? year)
        && moment.References.Contains(vow.DestinationId);

    /// <summary>
    /// Whether this fact came down wrong. The odds are those of every other book; what the writer had
    /// to go on only says how much learning is worth and how long ago it may as well have been.
    /// </summary>
    internal static bool Errs(IRng rng, LifeBasis basis, double learning, int age) => basis switch
    {
        LifeBasis.Witness => Tomes.Misremembers(rng, DetMath.Clamp01(learning + 0.30), age),
        LifeBasis.Record => Tomes.Misremembers(rng, learning, age),
        _ => Tomes.Misremembers(rng, learning * 0.40, Math.Max(age, 80)),
    };

    internal static int Moved(IRng rng, int year, LifeBasis basis, int first, int last)
    {
        int reach = basis switch
        {
            LifeBasis.Witness => 2,
            LifeBasis.Record => 5,
            _ => Tomes.MemoryDriftYears,
        };
        IRng drift = rng.Fork("drift");
        int by = drift.NextInt(1, reach + 1);
        int told = drift.Chance(0.5) ? year + by : year - by;
        return Math.Min(Math.Max(told, first), Math.Max(first, last));
    }

    private static List<EntityId> Friends(Figure figure, PublicRecord known, int year)
    {
        var friends = new List<EntityId>();
        foreach (FigureAffinity affinity in figure.Affinities)
        {
            if (!known.Knows(affinity) || friends.Contains(affinity.Other(figure.Id))) continue;
            if (figure.SpouseIds.Contains(affinity.Other(figure.Id))) continue;
            if (affinity.Outcome == AffinityOutcome.Betrayed) continue;

            bool declared = affinity.Acts.Exists(act =>
                act.Year <= year
                && act.SourceKind == EventKind.AffinityDeepened
                && act.Stage == AffinityStage.Friendship);
            if (declared) friends.Add(affinity.Other(figure.Id));
        }

        return friends;
    }

    private static List<EntityId> Taught(Figure figure, int year, bool teachers)
    {
        var people = new List<EntityId>();
        foreach (FigureMentorship tie in figure.Mentorships)
        {
            if (tie.StartYear > year || (tie.ApprenticeId == figure.Id) != teachers) continue;

            EntityId other = teachers ? tie.MentorId : tie.ApprenticeId;
            if (!people.Contains(other)) people.Add(other);
        }

        return people;
    }

    // -----------------------------------------------------------------------
    // The sections
    // -----------------------------------------------------------------------

    /// <summary>A passage being written, and everybody it names.</summary>
    internal sealed class Passage
    {
        private readonly List<string> _sentences = new();
        private readonly List<EntityId> _named = new();

        public bool IsEmpty => _sentences.Count == 0;

        public Passage(params EntityId[] named) => _named.AddRange(named);

        public void Say(string sentence, params EntityId[] named) => Say(sentence, (IEnumerable<EntityId>)named);

        public void Say(string sentence, IEnumerable<EntityId> named)
        {
            _sentences.Add(sentence);
            _named.AddRange(named);
        }

        public TomeSection Under(string heading) =>
            Tomes.Section(heading, string.Join(" ", _sentences), _named);
    }

    private static void Add(List<TomeSection> sections, string heading, Passage passage)
    {
        if (!passage.IsEmpty) sections.Add(passage.Under(heading));
    }

    private static Passage Origins(
        WorldState world, Figure figure, Pronouns p, PublicRecord known, int year, LifeBasis basis)
    {
        var text = new Passage(figure.Id);
        bool placed = world.Settlements.Contains(figure.BirthSettlementId);
        string born = basis == LifeBasis.Hearsay ? " is said to have been born " : " was born ";
        text.Say(
            (p == Pronouns.Own ? "I, " + figure.FullName + "," : figure.FullName) + born
                + (figure.BirthYear < 1 ? "before the years were counted" : "in " + Number(figure.BirthYear))
                + (placed ? " at " + world.NameOf(figure.BirthSettlementId) : string.Empty) + ".",
            figure.BirthSettlementId);

        if (basis != LifeBasis.Hearsay)
        {
            List<EntityId> parents = Existing(world, figure.Parents(), year);
            if (parents.Count > 0)
            {
                text.Say(
                    p.Subject + " was the " + (figure.Sex == Sex.Female ? "daughter" : "son") + " of "
                        + Names(world, parents) + ".",
                    parents);
            }
        }

        bool founder = known.Events.Any(entry =>
            entry.Kind == EventKind.DynastyFounded && entry.Object == figure.Id);
        if (world.Dynasties.Contains(figure.DynastyId) && !founder)
        {
            text.Say(p.Subject + " belonged to the " + world.NameOf(figure.DynastyId) + " house.", figure.DynastyId);
        }

        if (basis == LifeBasis.Hearsay)
        {
            if (founder && world.Dynasties.Contains(figure.DynastyId))
            {
                text.Say("The " + world.NameOf(figure.DynastyId) + " house began with " + p.Him + ".", figure.DynastyId);
            }

            return text;
        }

        foreach (HistoryEvent entry in known.Events)
        {
            if (entry.Kind != EventKind.OccupationTaken || entry.Subject != figure.Id) continue;

            string how = entry.DataValue(Narration.VoiceDataKey) == "young" ? " was put to " : " took to ";
            bool there = world.Settlements.Contains(entry.Location);
            text.Say(
                p.Subject + how + entry.DataValue("occupation")
                    + (there ? " at " + world.NameOf(entry.Location) : string.Empty)
                    + " in " + Number(entry.Year) + ".",
                entry.Location);
            break;
        }

        var homes = new List<EntityId>();
        foreach (Residence home in figure.Residences)
        {
            if (home.FromYear > year
                || home.SettlementId == figure.BirthSettlementId
                || homes.Contains(home.SettlementId)
                || !world.Settlements.Contains(home.SettlementId))
            {
                continue;
            }

            homes.Add(home.SettlementId);
        }

        if (homes.Count > 0)
        {
            homes = homes.Take(3).ToList();
            text.Say(p.Subject + (placed ? " later lived at " : " lived at ") + Names(world, homes) + ".", homes);
        }

        return text;
    }

    private static Passage Wants(Figure figure, Pronouns p, LifeTelling telling, int year)
    {
        var text = new Passage(figure.Id);

        if (telling.Motive is { } motive)
        {
            string wanted = p.He + " wanted " + motive.Wanted + ".";
            text.Say(
                telling.Basis == LifeBasis.Hearsay ? "It is said that " + wanted : Tomes.Capital(wanted),
                motive.References);
        }
        else
        {
            text.Say(telling.Basis == LifeBasis.Witness
                ? p.Subject + " never said what " + p.He + " wanted."
                : "Nobody wrote down what " + p.He + " wanted.");
        }

        foreach (FigureUndertaking goal in telling.Vows)
        {
            string vow = "In " + Number(goal.StartYear) + " " + p.He + " swore to "
                + (goal.Kind == UndertakingKind.Revenge ? "take " : "make ") + goal.Objective;
            bool over = goal.EndYear is int end && end <= year;
            string outcome = !over ? "."
                : goal.State == UndertakingState.Succeeded ? ", and did."
                : ", and never did.";
            text.Say(vow + outcome, goal.TargetId, goal.DestinationId, goal.ViaId);
        }

        return text;
    }

    private static Passage Turns(LifeTelling telling)
    {
        var text = new Passage();
        foreach (LifeMoment turn in telling.Turns)
        {
            text.Say(
                (telling.Basis == LifeBasis.Hearsay ? "It is said that in " : "In ")
                    + Number(turn.Year) + " " + turn.Clause + ".",
                turn.References);
        }

        return text;
    }

    private static Passage People(
        WorldState world, Figure figure, Pronouns p, PublicRecord known, LifeTelling telling, int year)
    {
        bool rumour = telling.Basis == LifeBasis.Hearsay;
        var text = new Passage(figure.Id);

        if (!rumour && GrewUpWith(world, figure, year) is { Count: > 0 } siblings)
        {
            siblings = siblings.Take(telling.Basis == LifeBasis.Witness ? 4 : 2).ToList();
            text.Say(p.Subject + " grew up with " + Names(world, siblings) + ".", siblings);
        }

        List<EntityId> spouses = Existing(world, figure.SpouseIds, year);
        foreach (EntityId spouse in spouses)
        {
            HistoryEvent? wedding = known.Events.FirstOrDefault(entry =>
                entry.Kind == EventKind.FigureMarried && (entry.Subject == spouse || entry.Object == spouse));
            text.Say(
                p.Subject + " married " + world.NameOf(spouse)
                    + (wedding is null || rumour ? string.Empty : " in " + Number(wedding.Year)) + ".",
                spouse);
        }

        List<EntityId> children = Existing(world, figure.ChildIds, year);
        if (children.Count > 0)
        {
            if (rumour)
            {
                // The one who ruled, or the first: the name a town would still have.
                EntityId heir = children.Find(id =>
                    world.Figures[id].Offices.Exists(office => office.Kind == OfficeKind.Ruler && office.FromYear <= year));
                if (heir.IsNone) heir = children[0];
                text.Say(
                    children.Count == 1
                        ? p.Subject + " had a child, " + world.NameOf(heir) + "."
                        : p.Subject + " had children, and only " + world.NameOf(heir) + " is still named.",
                    heir);
            }
            else
            {
                List<EntityId> named = children.Take(ChildrenNamed).ToList();
                text.Say(
                    children.Count == 1
                        ? p.Possessive + " only child was " + Names(world, named) + "."
                        : children.Count == named.Count
                            ? p.Possessive + " children were " + Names(world, named) + "."
                            : p.Subject + " had " + Number(children.Count) + " children, the first of them "
                                + Names(world, named) + ".",
                    named);
            }
        }

        if (telling.Teachers.Count > 0)
        {
            text.Say(p.Subject + " learned from " + Names(world, telling.Teachers) + ".", telling.Teachers);
        }

        if (telling.Pupils.Count > 0)
        {
            text.Say(p.Subject + " taught " + Names(world, telling.Pupils) + ".", telling.Pupils);
        }

        if (telling.Friends.Count > 0)
        {
            text.Say(
                p.Possessive + (telling.Friends.Count == 1 ? " friend was " : " friends were ")
                    + Names(world, telling.Friends) + ".",
                telling.Friends);
        }

        if (text.IsEmpty)
        {
            text.Say("Nobody is named beside " + p.Him + ".");
        }

        return text;
    }

    /// <summary>Brothers and sisters near enough in age to have shared a house.</summary>
    private static List<EntityId> GrewUpWith(WorldState world, Figure figure, int year)
    {
        var siblings = new List<EntityId>();
        foreach (EntityId parent in figure.Parents())
        {
            if (!world.Figures.Contains(parent)) continue;

            foreach (EntityId id in Existing(world, world.Figures[parent].ChildIds, year))
            {
                Figure child = world.Figures[id];
                if (id == figure.Id || siblings.Contains(id)) continue;
                if (Math.Abs(child.BirthYear - figure.BirthYear) > SharedChildhood) continue;

                // One who died in the cradle was not grown up with.
                if (child.AgeAtDeath is int age && age < MemoryAge) continue;

                siblings.Add(id);
            }
        }

        return siblings;
    }

    private static Passage Standing(
        WorldState world,
        Figure figure,
        Pronouns p,
        PublicRecord known,
        IReadOnlyList<BiographyInterpretation> themes,
        LifeTelling telling,
        int year)
    {
        bool rumour = telling.Basis == LifeBasis.Hearsay;
        var text = new Passage(figure.Id);

        Offices(world, figure, p, year, rumour, text);

        if (!rumour)
        {
            Succeeded(world, figure, p, year, text);

            RankStep? rank = figure.Service.LastOrDefault(step => step.Year <= year);
            if (rank is not null && rank.Rank >= MilitaryRank.FileLeader)
            {
                text.Say(
                    p.Subject + " rose to be " + rank.Title + " in the army of "
                        + world.NameOf(rank.CivilizationId) + ".",
                    rank.CivilizationId);
            }

            CraftStep? grade = figure.Grades.LastOrDefault(step => step.Year <= year);
            if (grade is not null)
            {
                text.Say(p.Subject + " was a " + Grades.Phrase(grade.Grade, figure.Craft) + ".", grade.SettlementId);
            }

            // What they were known for is worth a line only where it says more than what they wanted.
            if (themes
                    .Where(theme => theme.Theme != telling.Motive?.Theme)
                    .Select(LifeMotives.Reputation)
                    .FirstOrDefault(word => word is not null) is { } name)
            {
                text.Say("People knew " + p.Him + " as " + name + ".");
            }

            if (world.Religions.Contains(figure.ReligionId))
            {
                text.Say(p.Subject + " kept the faith of the " + world.NameOf(figure.ReligionId) + ".", figure.ReligionId);
            }

            int left = 2;
            foreach (Artifact work in world.Artifacts)
            {
                if (work.CreatorId != figure.Id || work.CreatedYear > year) continue;

                text.Say(
                    p.Subject + (work.Kind == ArtifactKind.Tome ? " wrote the " : " made the ") + work.Name + ".",
                    work.Id);
                if (--left == 0) break;
            }
        }

        if (Death(figure, year, rumour) is { } death)
        {
            text.Say(death);

            HistoryEvent? byname = known.Events.FirstOrDefault(entry =>
                entry.Kind == EventKind.EpithetEarned && entry.Subject == figure.Id);
            if (byname?.DataValue("styled") is { } styled)
            {
                text.Say("Afterwards people called " + p.Him + " " + styled + ".");
            }
        }
        else if (p != Pronouns.Own)
        {
            text.Say(p.Subject + " was alive when this was written.");
        }

        return text;
    }

    /// <summary>How the book says they died, or null where they were alive when it was written.</summary>
    private static string? Death(Figure figure, int year, bool rumour)
    {
        if (figure.DeathYear is not int death || death > year) return null;

        string subject = Pronouns.Of(figure).Subject;
        if (rumour) return subject + " is said to have died in " + Number(death) + ".";

        return figure.DeathCause == DeathCause.Execution
            ? subject + " was put to death in " + Number(death)
                + (figure.DeathDetail is { } reason ? ", " + reason : string.Empty) + "."
            : subject + " died in " + Number(death) + ", of "
                + (figure.DeathDetail ?? Houses.CauseLabel(figure.DeathCause)) + ".";
    }

    /// <summary>Who came to the throne after them, for each realm they had left.</summary>
    private static void Succeeded(WorldState world, Figure figure, Pronouns p, int year, Passage text)
    {
        var realms = new List<EntityId>();
        foreach (OfficeHolding office in figure.Offices)
        {
            if (office.Kind != OfficeKind.Ruler || office.ToYear is not int left || left > year) continue;
            if (realms.Contains(office.CivilizationId) || !world.Civilizations.Contains(office.CivilizationId)) continue;

            realms.Add(office.CivilizationId);
            List<EntityId> rulers = world.Civilizations[office.CivilizationId].RulerIds;
            int next = rulers.IndexOf(figure.Id) + 1;
            if (next == 0 || next >= rulers.Count || rulers[next] == figure.Id) continue;
            if (!world.Figures.Contains(rulers[next])
                || !world.Figures[rulers[next]].Offices.Exists(held =>
                    held.Kind == OfficeKind.Ruler
                    && held.CivilizationId == office.CivilizationId
                    && held.FromYear >= left
                    && held.FromYear <= year))
            {
                continue;
            }

            text.Say(
                "After " + p.Him + " " + world.NameOf(rulers[next]) + " ruled "
                    + world.NameOf(office.CivilizationId) + ".",
                rulers[next],
                office.CivilizationId);
        }
    }

    private static void Offices(
        WorldState world, Figure figure, Pronouns p, int year, bool rumour, Passage text)
    {
        List<OfficeHolding> held = figure.Offices.Where(office => office.FromYear <= year).ToList();
        if (held.Count == 0) return;

        if (rumour)
        {
            // The highest is what is still said of somebody. Kinds are numbered from the throne down.
            OfficeHolding best = held.OrderBy(office => (int)office.Kind).First();
            text.Say(
                p.Subject + " was once " + best.Title + " of " + world.NameOf(best.CivilizationId) + ".",
                best.CivilizationId);
            return;
        }

        // One office held three times is one office. A realm that elects its rulers has many of these.
        var posts = new List<(string Post, List<string> Spans)>();
        var realms = new List<EntityId>();
        foreach (OfficeHolding office in held)
        {
            // A governor held a town, and the realm only gave it.
            EntityId seat = world.Settlements.Contains(office.ScopeId) ? office.ScopeId : office.CivilizationId;
            string post = office.Title + " of " + world.NameOf(seat);
            string span = office.ToYear is int to && to <= year
                ? to == office.FromYear ? "in " + Number(to) : "from " + Number(office.FromYear) + " to " + Number(to)
                : "from " + Number(office.FromYear) + " until this was written";

            int at = posts.FindIndex(item => item.Post == post);
            if (at >= 0)
            {
                posts[at].Spans.Add(span);
                continue;
            }

            if (posts.Count == OfficesNamed) break;

            posts.Add((post, new List<string> { span }));
            realms.Add(office.CivilizationId);
            realms.Add(office.ScopeId);
        }

        text.Say(
            p.Subject + " was " + Tomes.Join(posts
                .Select(item => item.Post + " (" + string.Join("; ", item.Spans) + ")")
                .ToList()) + ".",
            realms);
    }

    /// <summary>How the writer knew. A reader who wants to weigh the book starts here.</summary>
    internal static Passage Closing(
        WorldState world,
        Settlement town,
        Figure figure,
        int year,
        BookHands hands,
        LifeBasis basis,
        List<Artifact> works,
        string told = "life")
    {
        Pronouns p = Pronouns.Of(figure);
        Figure? writer = hands.Writer;
        var text = new Passage(figure.Id, town.Id, writer?.Id ?? EntityId.None);

        if (basis == LifeBasis.Witness && writer is not null)
        {
            if (writer.Id == figure.Id)
            {
                text.Say("I wrote this myself, at " + town.Name + ".");
            }
            else if (Overlapped(writer, figure, year) && Tie(writer, figure) is { } tie)
            {
                text.Say(
                    "The writer, " + writer.FullName + ", was " + p.His + " " + tie
                        + " and wrote from memory, at " + town.Name + ".");
            }
            else
            {
                text.Say(
                    figure.FullName + " told " + p.His + " " + told + " to " + writer.FullName
                        + ", who wrote it down at " + town.Name + ".");
            }

            return text;
        }

        if (basis == LifeBasis.Record)
        {
            works = works.Where(IsRecord).ToList();
            List<Artifact> read = works.Take(WorksNamed).ToList();
            text.Say(
                (writer is null
                    ? "Whoever wrote this did not know " + p.Him
                    : "The writer, " + writer.FullName + ", did not know " + p.Him)
                    + ", and worked from books kept at " + town.Name + ": "
                    + Tomes.Join(read.Select(work => "the " + work.Name).ToList())
                    + (works.Count > read.Count ? ", among others." : "."),
                read.Select(work => work.Id));
        }
        else
        {
            text.Say("Little was known of " + p.Him + " when this was written.");
            if (works.Count == 0)
            {
                text.Say(
                    "No book kept at " + town.Name + " named " + p.Him + ", so this holds only what people said.");
            }
            else
            {
                Artifact older = works[^1];
                text.Say(
                    "The " + older.Name + ", kept at " + town.Name + ", held only what people said, and so does this.",
                    older.Id);
            }
        }

        if (basis == LifeBasis.Hearsay && writer is not null)
        {
            text.Say("The writer, " + writer.FullName + ", did not know " + p.Him + ".");
        }

        return text;
    }

    private static List<EntityId> Existing(WorldState world, IEnumerable<EntityId> ids, int year) =>
        ids.Where(id => world.Figures.Contains(id) && world.Figures[id].BirthYear <= year).ToList();

    private static string Names(WorldState world, IReadOnlyList<EntityId> ids) =>
        Tomes.Join(ids.Select(world.NameOf).ToList());

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
