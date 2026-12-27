using System.Globalization;
using HistoryEngine.Biography.Evidence;
using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>Tales about people long dead, by somebody who found them in an older book (#239).</summary>
/// <remarks>
/// <para><b>No line, no tale.</b> A scribe can only choose somebody named in a work their own town
/// keeps, and is likelier to choose whoever more of its books name. Rank is never asked. Somebody great
/// whom no surviving book mentions is forgotten.</para>
///
/// <para><b>A tale starts from the book and not from the record.</b> It takes up the few facts the older
/// account left (<see cref="LifeTold"/>) and changes one or two of them. The next tale starts from this
/// one, so the third account of a life can be a long way from the first.</para>
///
/// <para><b>Nothing an author wrote is retold.</b> Nobody an author named or gave a place in their
/// history becomes a legend, no battle of a written war is lent to anybody, and in a world with a written
/// history a tale changes no year and gives none for the turn of a life.</para>
/// </remarks>
internal static class Legends
{
    /// <summary>What a scribe's goal says while such a book is being written.</summary>
    public const string Objective = "the legend of somebody long dead";

    /// <summary>Years after which somebody is out of living memory, and between two accounts of one life.</summary>
    internal const int LivingMemory = 50;

    /// <summary>Years after which nobody at all is left who knew them.</summary>
    private const int Nobody = 100;

    /// <summary>Of the scribes who begin a book, the share who look first at what their town holds.</summary>
    private const double ReadsFirst = 0.40;

    /// <summary>Chance that a retelling changes a second thing.</summary>
    private const double SecondChange = 0.50;

    /// <summary>Works a tale names among those it came from.</summary>
    private const int WorksNamed = 3;

    private static readonly string[] Titles = { "Legend", "Tale", "Lay", "Saga" };

    private static readonly string[] Ordinals = { "", "Second ", "Third ", "Fourth ", "Fifth " };

    /// <summary>What a tale can say somebody wanted when nobody any longer knows.</summary>
    private static readonly string[] Wants =
    {
        "to grow rich",
        "a name won in war",
        "to be left alone by the great",
        "to answer to nobody",
        "a new start in a new place",
        "to know things, and to write them down",
        "one strong hand over the realm",
    };

    /// <summary>What a retelling can change.</summary>
    private enum Change
    {
        Motive = 0,
        Companion = 1,
        Ending = 2,
        Date = 3,
        Deed = 4,
    }

    /// <summary>Somebody to write about, and the book they were found in.</summary>
    internal readonly record struct Found(Figure Subject, Artifact Book);

    /// <summary>
    /// What a legend is called, before "of" and its subject's name. A second one about the same person has
    /// another word, so a reader can tell them apart in a list.
    /// </summary>
    public static string Title(WorldState world, EntityId subject)
    {
        int earlier = 0;
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is { Kind: TomeContentKind.Legend } contents && contents.SubjectId == subject)
            {
                earlier++;
            }
        }

        return Ordinals[Math.Min(earlier / Titles.Length, Ordinals.Length - 1)] + Titles[earlier % Titles.Length];
    }

    // -----------------------------------------------------------------------
    // Who is chosen
    // -----------------------------------------------------------------------

    /// <summary>Whom a scribe finds in the books of their town, if they look there first and find anybody.</summary>
    internal static Found? Find(WorldState world, Settlement town, int year, IRng rng)
    {
        IRng reading = rng.Fork("legend");
        if (!reading.Chance(ReadsFirst)) return null;

        var named = new DetMap<EntityId, int>();
        foreach (Artifact work in Shelves.Of(world, town.Id))
        {
            TomeContents contents = work.TomeContents!;
            int held = (work.IsExtant && work.HolderId == town.Id ? 1 : 0)
                + contents.Copies.Count(copy => copy.IsExtant && copy.SettlementId == town.Id);
            foreach (EntityId id in contents.Sections
                .SelectMany(section => section.References)
                .Append(contents.SubjectId)
                .Where(id => id.Kind == EntityKind.Figure)
                .Distinct())
            {
                named[id] = named.GetOrDefault(id, 0) + held;
            }
        }

        List<EntityId> known = named.Keys.Where(id => CanBeRetold(world, id, year)).ToList();
        if (known.Count == 0) return null;

        Figure subject = world.Figures[reading.Fork("who").PickWeighted(known, id => named[id])];
        return new Found(subject, Older(WrittenLives.WorksNaming(world, town, subject.Id, year), subject));
    }

    private static bool CanBeRetold(WorldState world, EntityId id, int year)
    {
        if (!world.Figures.Contains(id)) return false;

        Figure figure = world.Figures[id];
        if (figure.DeathYear is not int death || year - death < LivingMemory) return false;
        if (figure.AgeIn(death) < Succession.MajorityAge || IsAuthored(world, figure)) return false;

        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is { Kind: TomeContentKind.Biography or TomeContentKind.Legend } contents
                && contents.SubjectId == id
                && year - artifact.CreatedYear < LivingMemory)
            {
                return false;
            }
        }

        return !Commissions.IsBeingWritten(world, id);
    }

    private static bool IsAuthored(WorldState world, Figure figure) =>
        world.History is { } history && history.Casting.IsCast(figure);

    /// <summary>The account a retelling starts from: the latest life of them, or the latest mention.</summary>
    private static Artifact Older(List<Artifact> works, Figure subject) =>
        works.LastOrDefault(work => Tells(work, subject)) ?? works[^1];

    private static bool Tells(Artifact work, Figure subject) =>
        work.TomeContents is { Told: not null } contents && contents.SubjectId == subject.Id;

    // -----------------------------------------------------------------------
    // What is told
    // -----------------------------------------------------------------------

    /// <param name="read">The book the scribe set out from. It counts even where the town has lost it since.</param>
    public static TomeContents Compose(
        WorldState world, Settlement town, Figure figure, EntityId read, int year, IRng rng, Figure writer)
    {
        List<Artifact> works = WrittenLives.WorksNaming(world, town, figure.Id, year);
        if (world.Artifacts.Contains(read) && !works.Exists(work => work.Id == read))
        {
            works.Add(world.Artifacts[read]);
            works.Sort(static (a, b) => a.Id.CompareTo(b.Id));
        }

        Artifact older = Older(works, figure);
        LifeTold before = Tells(older, figure) ? older.TomeContents!.Told! : Mentioned(world, figure, older);
        LifeTold told = Retell(world, town, figure, before, rng.Fork("legend"));

        var sections = new List<TomeSection>
        {
            Tale(world, figure, told, year),
            Tomes.Section(
                "How it ended",
                told.Ending?.Text ?? "How " + Pronouns.Of(figure).He + " died, the tale does not say.",
                new List<EntityId> { figure.Id }),
            Sources(town, figure, works, writer, year),
        };

        return new TomeContents(TomeContentKind.Legend, figure.Id, EntityId.None, sections, year)
        {
            Told = told,
            Sources = works.Select(work => work.Id).ToList(),
        };
    }

    /// <summary>What a book about something else says of a person it only mentions.</summary>
    /// <remarks>
    /// The heaviest moment of theirs whose people and places the book names beside them. A moment it does
    /// not name is one its reader could not know of.
    /// </remarks>
    private static LifeTold Mentioned(WorldState world, Figure figure, Artifact book)
    {
        TomeContents contents = book.TomeContents!;
        List<EntityId> beside = contents.Sections
            .Where(section => section.References.Contains(figure.Id))
            .SelectMany(section => section.References)
            .Append(contents.SubjectId)
            .ToList();
        PublicRecord known = PublicRecord.Of(world, figure, Math.Max(book.CreatedYear, contents.LatestYear));

        LifeMoment? moment = LifeMoments.Of(world, figure, known, Pronouns.Of(figure))
            .Where(item => item.References.Any(id => !id.IsNone)
                && item.References.All(id => id.IsNone || beside.Contains(id)))
            .OrderByDescending(item => item.Weight)
            .ThenBy(item => item.Year)
            .ThenBy(item => item.Order)
            .FirstOrDefault();
        return moment is null
            ? LifeTold.Nothing
            : LifeTold.Nothing with { Turn = new ToldFact(moment.Clause, moment.References, moment.Year) };
    }

    /// <summary>The older account with one or two things in it changed.</summary>
    internal static LifeTold Retell(
        WorldState world, Settlement town, Figure figure, LifeTold before, IRng rng)
    {
        // Any year may be one an author wrote something in, so none is given that the tale could get wrong.
        bool dated = world.History is null;
        LifeTold told = before;
        if (!dated && told.Turn is { } turn) told = told with { Turn = turn with { Year = null } };

        var changes = new List<Change> { Change.Motive, Change.Companion, Change.Ending, Change.Deed };
        if (told.Turn is { Year: not null }) changes.Add(Change.Date);

        int wanted = rng.Fork("second").Chance(SecondChange) ? 2 : 1;
        IRng which = rng.Fork("which");
        while (wanted > 0 && changes.Count > 0)
        {
            Change change = changes[which.NextInt(changes.Count)];
            changes.Remove(change);
            IRng roll = rng.Fork("change", (int)change);
            LifeTold? changed = change switch
            {
                Change.Motive => Motive(told, roll),
                Change.Companion => Companion(told, roll),
                Change.Ending => Ending(told, roll),
                Change.Date => Date(told, roll),
                _ => Deed(told, roll),
            };
            if (changed is null) continue;

            // Moving the year of a deed and putting another in its place are the same change.
            if (change == Change.Date) changes.Remove(Change.Deed);
            if (change == Change.Deed) changes.Remove(Change.Date);
            told = changed;
            wanted--;
        }

        return told;

        LifeTold Date(LifeTold old, IRng roll) =>
            old with { Turn = old.Turn! with { Year = Moved(figure, old.Turn.Year!.Value, roll) } };

        LifeTold Motive(LifeTold old, IRng roll) =>
            old with
            {
                Motive = new ToldFact(
                    roll.Pick(Wants.Where(want => want != old.Motive?.Text).ToList()), Array.Empty<EntityId>()),
            };

        LifeTold? Companion(LifeTold old, IRng roll)
        {
            List<EntityId> rulers = RulersBeside(world, town, figure);
            rulers.Remove(old.CompanionId);

            // Somebody drops out of a story as easily as somebody comes into it.
            if (!old.CompanionId.IsNone && (rulers.Count == 0 || roll.Chance(0.34)))
            {
                return old with { CompanionId = EntityId.None };
            }

            return rulers.Count == 0 ? null : old with { CompanionId = roll.Pick(rulers) };
        }

        LifeTold? Deed(LifeTold old, IRng roll)
        {
            List<Battle> battles = BattlesOf(world, town, figure);
            battles.RemoveAll(battle => old.Turn?.References.Contains(battle.Id) == true);
            if (battles.Count == 0) return null;

            Battle battle = roll.Pick(battles);
            string deed = Pronouns.Of(figure).He + " fought at the " + battle.Name;
            return old with
            {
                Turn = new ToldFact(
                    battle.VictorId.IsNone ? deed : deed + ", which " + world.NameOf(battle.VictorId) + " won",
                    new[] { battle.Id, battle.VictorId },
                    dated ? battle.Year : null),
            };
        }

        LifeTold Ending(LifeTold old, IRng roll)
        {
            List<ToldFact> endings = Endings(figure, dated ? old.Ending?.Year : null, roll);
            endings.RemoveAll(ending => ending.Text == old.Ending?.Text);
            return old with { Ending = roll.Pick(endings) };
        }
    }

    /// <summary>The turn of a life as one sentence, with the year the account gives or without any.</summary>
    internal static string? TurnSentence(LifeTold told) => told.Turn is not { } turn ? null
        : turn.Year is int year ? "In " + Number(year) + " " + turn.Text + "."
        : "As the tale goes, " + turn.Text + ".";

    /// <summary>A year a few years off, inside the life it belongs to.</summary>
    private static int Moved(Figure figure, int year, IRng roll)
    {
        int first = Math.Max(1, figure.BirthYear);
        int last = Math.Max(first, figure.DeathYear!.Value);
        int by = roll.Fork("drift").NextInt(1, Tomes.MemoryDriftYears + 1);
        int later = Math.Clamp(year + by, first, last);
        int earlier = Math.Clamp(year - by, first, last);
        int told = roll.Fork("way").Chance(0.5) ? later : earlier;
        return told != year ? told : later != year ? later : earlier;
    }

    /// <summary>The rulers of the scribe's own realm who were grown while this person was.</summary>
    private static List<EntityId> RulersBeside(WorldState world, Settlement town, Figure figure) =>
        world.Civilizations[town.CivilizationId].RulerIds
            .Distinct()
            .Where(id => id != figure.Id && world.Figures.Contains(id))
            .Select(id => world.Figures[id])
            .Where(ruler => !IsAuthored(world, ruler)
                && ruler.BirthYear + Succession.MajorityAge <= figure.DeathYear
                && (ruler.DeathYear ?? int.MaxValue) >= figure.BirthYear + Succession.MajorityAge)
            .Select(ruler => ruler.Id)
            .ToList();

    /// <summary>The battles of the scribe's own realm that somebody could lend to this person.</summary>
    private static List<Battle> BattlesOf(WorldState world, Settlement town, Figure figure)
    {
        var battles = new List<Battle>();
        foreach (Battle battle in world.Battles)
        {
            if (battle.AttackerId != town.CivilizationId && battle.DefenderId != town.CivilizationId) continue;
            if (!battle.IsResolved || figure.AgeIn(battle.Year) < Succession.MajorityAge) continue;
            if ((battle.EndYear ?? battle.Year) > figure.DeathYear) continue;
            if (world.History?.IsWritten(world.Wars[battle.WarId]) == true) continue;

            battles.Add(battle);
        }

        return battles;
    }

    private static List<ToldFact> Endings(Figure figure, int? year, IRng roll)
    {
        Pronouns p = Pronouns.Of(figure);
        var endings = new List<string>
        {
            "It is told that " + p.He + " never died, but walked out one night and was not seen again.",
            "It is told that " + p.He + " was buried in secret, and that nobody knows where.",
            "It is told that " + p.He + " was betrayed at the end by somebody " + p.He + " trusted.",
            "It is told that " + p.He + " sleeps under a hill, and will wake when " + p.He + " is needed.",
            "It is told that " + p.He + " died far from home, and asked to be carried back.",
        }.Select(text => new ToldFact(text, Array.Empty<EntityId>())).ToList();

        if (year is int told)
        {
            int moved = Moved(figure, told, roll);
            endings.Add(new ToldFact(
                p.Subject + " is said to have died in " + Number(moved) + ".", Array.Empty<EntityId>(), moved));
        }

        return endings;
    }

    // -----------------------------------------------------------------------
    // The pages
    // -----------------------------------------------------------------------

    private static TomeSection Tale(WorldState world, Figure figure, LifeTold told, int year)
    {
        Pronouns p = Pronouns.Of(figure);
        var refs = new List<EntityId> { figure.Id };
        var lines = new List<string>
        {
            "This is a tale about " + figure.FullName + ", told "
                + Number(year - figure.DeathYear!.Value) + " years after " + p.His + " death.",
        };

        if (told.Motive is { } motive)
        {
            lines.Add("It is said that " + p.He + " wanted " + motive.Text + ".");
            refs.AddRange(motive.References);
        }

        if (told.Turn is { } turn)
        {
            lines.Add(turn.Year is int when
                ? "It is said that in " + Number(when) + " " + turn.Text + "."
                : TurnSentence(told)!);
            refs.AddRange(turn.References);
        }

        if (!told.CompanionId.IsNone)
        {
            lines.Add("The tale sets " + world.NameOf(told.CompanionId) + " beside " + p.Him + ".");
            refs.Add(told.CompanionId);
        }

        return Tomes.Section("What is told", string.Join(" ", lines), refs);
    }

    private static TomeSection Sources(Settlement town, Figure figure, List<Artifact> works, Figure writer, int year)
    {
        List<Artifact> read = works.TakeLast(WorksNamed).ToList();
        string left = year - figure.DeathYear >= Nobody ? "Nobody" : "Hardly anybody";
        return Tomes.Section(
            "Where the tale comes from",
            "The writer, " + writer.FullName + ", found the story in "
                + (works.Count == 1 ? "a book" : "books") + " kept at " + town.Name + ": "
                + Tomes.Join(read.Select(work => "the " + work.Name).ToList())
                + (works.Count > read.Count ? ", among others. " : ". ")
                + left + " was left who knew " + Pronouns.Of(figure).Him + ".",
            read.Select(work => work.Id)
                .Prepend(writer.Id)
                .Prepend(town.Id)
                .Prepend(figure.Id)
                .ToList());
    }

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
