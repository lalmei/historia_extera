using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Hidden groups, and what really happened behind some of the events.</summary>
public sealed record ExportSecrets(IReadOnlyList<ExportHiddenGroup> Groups, IReadOnlyList<ExportSecret> All)
{
    internal static ExportSecrets? Of(WorldState world)
    {
        SecretsOfAWorld made = Secrets.Of(world);
        return new ExportSecrets(
            made.Groups.Select(one => new ExportHiddenGroup(
                one.Kind, one.Key, one.Name, one.TownId, one.Aim, one.Year, one.EndedYear, one.End == HiddenGroupEnd.None ? null : one.End, one.Acted,
                one.Members.Select(member => new ExportHiddenMember(member.FigureId, member.Role, member.Year)).ToArray(),
                one.Events)).ToArray(),
            made.All.Select(one => new ExportSecret(
                one.Kind, one.Year, one.PlaceId, one.SubjectId, Known(one.WhoId), Known(one.OtherId), one.Truth, one.Recorded, Index(one.Group),
                one.Knows, one.LiarId, one.Cover, one.Events,
                one.Clues.Select(clue => new ExportClue(
                    clue.Kind, clue.Line, clue.AtId, Known(clue.WhoId), Known(clue.AboutId), clue.Year, Index(clue.EventId))).ToArray(),
                Index(one.Next))).ToArray());
    }

    private static EntityId? Known(EntityId id) => id.IsNone ? null : id;

    private static int? Index(int at) => at < 0 ? null : at;
}

/// <summary>A brotherhood, smugglers, a cult or a cabal.</summary>
/// <param name="Key">Names its sign in the viewer's words.</param>
/// <param name="Aim">With the kind, names what they want.</param>
/// <param name="Acted">It acted in the run, with <see cref="WorldFeatures.Plots"/>. The others only explain what happened.</param>
/// <param name="EventIds">What is laid at its door.</param>
public sealed record ExportHiddenGroup(
    HiddenGroupKind Kind, string Key, string Name, EntityId TownId, int Aim, int Year, int? EndedYear, HiddenGroupEnd? End, bool Acted,
    IReadOnlyList<ExportHiddenMember> Members, IReadOnlyList<int> EventIds);

public sealed record ExportHiddenMember(EntityId FigureId, string Role, int Year);

/// <summary>What happened behind an event. Its sentences are named here and written in the viewer's language files.</summary>
/// <param name="Truth">With the kind, the sentence that says it.</param>
/// <param name="Recorded">The history itself holds it. Only the words are added.</param>
/// <param name="Group">Index in <see cref="ExportSecrets.Groups"/>.</param>
/// <param name="Next">Index in <see cref="ExportSecrets.All"/> of the secret its trail goes on to.</param>
public sealed record ExportSecret(
    SecretKind Kind, int Year, EntityId PlaceId, EntityId SubjectId, EntityId? WhoId, EntityId? OtherId, string Truth, bool Recorded, int? Group,
    IReadOnlyList<EntityId> Knows, EntityId LiarId, int Cover, IReadOnlyList<int> EventIds, IReadOnlyList<ExportClue> Clues, int? Next);

/// <summary>One step of the trail, and who or what holds it.</summary>
public sealed record ExportClue(string Kind, int Line, EntityId AtId, EntityId? WhoId, EntityId? AboutId, int Year, int? EventId);
