using HistoryEngine.Biography;
using HistoryEngine.Biography.Evidence;
using HistoryEngine.Biography.Interpretation;
using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>Something a person may have wanted, in the words a book uses for it.</summary>
/// <param name="Wanted">Reads after "she wanted ".</param>
/// <param name="Theme">The theme it was read from, or null for a mere leaning.</param>
internal sealed record LifeMotive(
    string Wanted, IReadOnlyList<EntityId> References, BiographyTheme? Theme = null);

/// <summary>What a person wanted and what they were known for, read from the themes of their life.</summary>
/// <remarks>
/// The themes and their scores are the ones the figure's page is built on. The words are not: those
/// are written for a reader outside the world, and speak of the record and the chronicle in every
/// other line.
/// </remarks>
internal static class LifeMotives
{
    /// <summary>How strong a leaning must be before somebody else would have noticed it.</summary>
    private const double Marked = 0.55;

    /// <summary>Everything this person can fairly be said to have wanted, the best founded first.</summary>
    public static List<LifeMotive> Of(
        WorldState world, BiographyContext context, IReadOnlyList<BiographyInterpretation> themes)
    {
        var motives = new List<LifeMotive>();
        foreach (BiographyInterpretation theme in themes)
        {
            if (FromTheme(world, context, theme) is { } motive) Add(motive with { Theme = theme.Theme });
        }

        foreach (BiographyDial dial in Enum.GetValues<BiographyDial>()
                     .Where(dial => context.Dial(dial) >= Marked)
                     .OrderByDescending(context.Dial)
                     .ThenBy(dial => (int)dial))
        {
            Add(FromLeaning(world, context, dial));
        }

        return motives;

        void Add(LifeMotive motive)
        {
            if (!motives.Exists(other => other.Wanted == motive.Wanted)) motives.Add(motive);
        }
    }

    /// <summary>What people called them, or null where the theme is no reputation.</summary>
    public static string? Reputation(BiographyInterpretation theme) => theme.Theme switch
    {
        BiographyTheme.EnduringLoyalty => "a faithful friend",
        BiographyTheme.ReligiousDevotion => "a devout servant of the faith",
        BiographyTheme.ScholarlyLife => "a learned hand",
        BiographyTheme.CommercialSuccess => "a lucky trader",
        BiographyTheme.CommercialFailure => "an unlucky trader",
        BiographyTheme.TerritorialAmbition => "a hard campaigner",
        BiographyTheme.ViolentConflict => "a dangerous enemy",
        BiographyTheme.ConsolidationOfPower => "somebody who shared power with nobody",
        BiographyTheme.ResistanceToAuthority => "somebody who did not forgive a slight",
        BiographyTheme.Isolation => "somebody who kept away from courts",
        BiographyTheme.InstitutionalService => "a steady servant of the realm",
        BiographyTheme.ReligiousScholarship => "a careful reader of the faith",
        _ => null,
    };

    private static LifeMotive? FromTheme(
        WorldState world, BiographyContext context, BiographyInterpretation theme)
    {
        Figure figure = context.Figure;
        Pronouns p = Pronouns.Of(figure);
        switch (theme.Theme)
        {
            case BiographyTheme.Rootedness when Evidence(EvidenceKind.LongResidence) is { } home:
                return Named("to live out " + p.His + " days at " + world.NameOf(home.PlaceId), home.PlaceId);
            case BiographyTheme.EnduringLoyalty when Evidence(EvidenceKind.Friendship) is { } friend:
                return Named("to stand by " + world.NameOf(friend.RelatedFigureId), friend.RelatedFigureId);
            case BiographyTheme.TransmissionOfKnowledge when Evidence(EvidenceKind.Mentorship) is { } tie:
                bool taught = figure.Mentorships.Exists(item =>
                    item.MentorId == figure.Id && item.ApprenticeId == tie.RelatedFigureId);
                return Named(taught
                    ? "what " + p.He + " knew to outlive " + p.Him
                    : "to be worth the teaching " + p.He + " had from " + world.NameOf(tie.RelatedFigureId),
                    tie.RelatedFigureId);
            case BiographyTheme.ViolentConflict when Evidence(EvidenceKind.Feud) is { } feud:
                return Named("to get the better of " + world.NameOf(feud.RelatedFigureId), feud.RelatedFigureId);
            case BiographyTheme.ReligiousDevotion:
                return Faith("to serve the faith");
            case BiographyTheme.ReligiousScholarship:
                return Faith("to understand the faith " + p.He + " served");
            case BiographyTheme.ScholarlyLife:
                return Plain("to know things, and to write them down");
            case BiographyTheme.CommercialSuccess or BiographyTheme.CommercialFailure:
                return Plain("to make " + p.His + " fortune by trade");
            case BiographyTheme.TerritorialAmbition:
                return Plain("a name won in war");
            case BiographyTheme.FrontierLife:
                return Plain("a new start in a new place");
            case BiographyTheme.ConsolidationOfPower:
                return Plain("power, and nobody beside " + p.Him + " to share it");
            case BiographyTheme.ResistanceToAuthority:
                return Plain("the office " + p.He + " had been refused");
            case BiographyTheme.InstitutionalService:
                return Realm("to serve {0} well");
            case BiographyTheme.Isolation:
                return Plain("to be left alone by the great");
            default:
                return null;
        }

        BiographyEvidence? Evidence(EvidenceKind kind) =>
            theme.Evidence.FirstOrDefault(item =>
                item.Kind == kind && (!item.PlaceId.IsNone || !item.RelatedFigureId.IsNone));

        LifeMotive Realm(string wanted) => InRealm(world, figure, wanted);

        LifeMotive Faith(string wanted) => Named(wanted, figure.ReligionId);
    }

    private static LifeMotive FromLeaning(WorldState world, BiographyContext context, BiographyDial dial)
    {
        Pronouns p = Pronouns.Of(context.Figure);
        return dial switch
        {
            BiographyDial.Aggression => Plain("to win, and hated to be bested"),
            BiographyDial.Expansionism => InRealm(world, context.Figure, "to see {0} grow"),
            BiographyDial.Piety => Named("to live as the faith asks", context.Figure.ReligionId),
            BiographyDial.Tradition => Plain("things kept as " + p.His + " elders had kept them"),
            BiographyDial.Mercantile => Plain("to grow rich"),
            BiographyDial.Learning => Plain("to learn, and asked questions of everybody"),
            BiographyDial.Centralism => Plain("one strong hand over the realm"),
            _ => Plain("to answer to nobody"),
        };
    }

    private static LifeMotive InRealm(WorldState world, Figure figure, string wanted) =>
        world.Civilizations.Contains(figure.CivilizationId)
            ? Named(
                wanted.Replace("{0}", world.NameOf(figure.CivilizationId), StringComparison.Ordinal),
                figure.CivilizationId)
            : Plain(wanted.Replace("{0}", "the realm", StringComparison.Ordinal));

    private static LifeMotive Plain(string wanted) => new(wanted, Array.Empty<EntityId>());

    private static LifeMotive Named(string wanted, EntityId id) => new(wanted, new[] { id });
}
