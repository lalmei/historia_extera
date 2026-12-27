using HistoryEngine.Biography.Evidence;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>The words a book uses for the person it is about.</summary>
internal readonly record struct Pronouns(string He, string Him, string His)
{
    public static Pronouns Of(Figure figure) => figure.Sex == Sex.Female
        ? new Pronouns("she", "her", "her")
        : new Pronouns("he", "him", "his");

    /// <summary>Somebody writing of themselves. Every sentence is in the past, so the verbs stay as they are.</summary>
    public static Pronouns Own { get; } = new("I", "me", "my");

    public string Subject => Tomes.Capital(He);

    public string Possessive => Tomes.Capital(His);
}

/// <summary>What sort of thing a moment was, so that one life is not told as four of the same.</summary>
internal enum MomentKind
{
    Throne,
    Office,
    Arms,
    War,
    House,
    Loss,
    Quarrel,
    Plot,
    Faith,
    Craft,
    Road,
    Sky,
    Treasure,
    Hardship,
    Care,
}

/// <summary>Something that happened to a person and may have turned their life.</summary>
/// <param name="Clause">What happened, as it reads after "In 120 ".</param>
/// <param name="Dated">
/// Whether another passage gives the same year, as the list of offices does. A scribe who moved it
/// would contradict their own book on the same page.
/// </param>
internal sealed record LifeMoment(
    int Year,
    int Order,
    MomentKind Kind,
    double Weight,
    string Clause,
    IReadOnlyList<EntityId> References,
    bool Dated = false);

/// <summary>Reads the turning points of a life out of the chronicle.</summary>
/// <remarks>
/// Only from the chronicle, never from the figure's own memories or bonds. Every moment here has a
/// line somebody wrote, so nothing private can reach a book this way. The one thing a line can still
/// give away is a plot not yet found out behind a betrayal: that cause is left out.
/// </remarks>
internal static class LifeMoments
{
    /// <summary>Below this, something that happened and changed little.</summary>
    private const double Slight = 0.25;

    public static List<LifeMoment> Of(WorldState world, Figure figure, PublicRecord known, Pronouns p)
    {
        var moments = new List<LifeMoment>();
        bool settled = false;

        foreach (HistoryEvent entry in known.Events)
        {
            if (entry.Year < figure.BirthYear) continue;
            if (figure.DeathYear is int death && entry.Year > death) continue;

            // The first trade is where somebody came from. Only a change of one is a turn.
            if (entry.Kind == EventKind.OccupationTaken && entry.Subject == figure.Id && !settled)
            {
                settled = true;
                continue;
            }

            if (Read(world, figure, known, entry, p) is { } moment) moments.Add(moment);
        }

        // A journey that ended badly is on two lines, and the bad end is the one worth telling.
        moments.RemoveAll(moment => moment.Kind == MomentKind.Road
            && moments.Exists(other => other.Kind == MomentKind.Hardship
                && other.Year == moment.Year
                && other.References[0] == moment.References[0]));
        return moments;
    }

    /// <summary>The heaviest moments, no two of a kind until every kind has had its turn.</summary>
    public static List<LifeMoment> Choose(IReadOnlyList<LifeMoment> moments, int count)
    {
        // A change of address is a turn only in a life that has no other.
        List<LifeMoment> telling = moments.Where(moment => moment.Weight >= Slight).ToList();
        var ranked = (telling.Count > 0 ? telling : moments)
            .OrderByDescending(moment => moment.Weight)
            .ThenBy(moment => moment.Year)
            .ThenBy(moment => moment.Order)
            .ToList();
        var chosen = new List<LifeMoment>();

        for (int round = 1; round <= 2 && chosen.Count < count; round++)
        {
            foreach (LifeMoment moment in ranked)
            {
                if (chosen.Count >= count) break;
                if (chosen.Contains(moment)) continue;
                if (chosen.Count(other => other.Kind == moment.Kind) >= round) continue;
                if (chosen.Exists(other => other.Clause == moment.Clause)) continue;

                chosen.Add(moment);
            }
        }

        return chosen;
    }

    private static LifeMoment? Read(
        WorldState world, Figure figure, PublicRecord known, HistoryEvent entry, Pronouns p)
    {
        bool subject = entry.Subject == figure.Id;
        bool obj = entry.Object == figure.Id;
        EntityId other = subject ? entry.Object : entry.Subject;
        bool someone = world.Figures.Contains(other);
        string name = world.NameOf(other);
        string place = world.NameOf(entry.Location);
        bool placed = world.Settlements.Contains(entry.Location);

        switch (entry.Kind)
        {
            // ---- The throne ----
            case EventKind.RulerCrowned when subject:
                return Tell(MomentKind.Throne, 1.0,
                    $"{p.He} became {entry.DataValue("title")} of {name}", true, entry.Object);
            case EventKind.RulerDeposed when subject:
                return Tell(MomentKind.Throne, 1.0,
                    $"{p.He} was driven from the throne of {name}", true, entry.Object);
            case EventKind.RulerAbdicated when subject:
                return Tell(MomentKind.Throne, 0.90,
                    $"{p.He} gave up the throne of {name}", true, entry.Object);
            case EventKind.RulerTermEnded when subject:
                return Tell(MomentKind.Throne, 0.45,
                    $"{p.He} laid down the office of {entry.DataValue("title")} of {name}", true, entry.Object);
            case EventKind.SuccessionDisputed when someone && (subject || obj):
                return Tell(MomentKind.Throne, 0.85, subject
                    ? $"{p.He} won a disputed throne from {name}"
                    : $"{p.He} lost a disputed throne to {name}", true, other, entry.Location);
            case EventKind.RegencyBegan when someone && (subject || obj):
                return Tell(MomentKind.Throne, 0.70, subject
                    ? $"{p.He} became regent for {name}, who was still a child"
                    : $"{name} became regent for {p.Him}, for {p.He} was still a child", true, other);
            case EventKind.RevoltUsurped when !subject:
                return Tell(MomentKind.Throne, 1.0,
                    $"{p.He} took the throne of {world.NameOf(entry.Object)} after a rising at {world.NameOf(entry.Subject)}",
                    true, entry.Object, entry.Subject);
            case EventKind.RevoltSeceded when IsNamed("ruler"):
                return Tell(MomentKind.Throne, 1.0,
                    $"{p.He} broke {world.NameOf(entry.Subject)} away from {world.NameOf(entry.Object)}",
                    false, entry.Subject, entry.Object);
            case EventKind.RevoltBroke when IsNamed("leader"):
                return Tell(MomentKind.War, 0.95,
                    $"{p.He} led {world.NameOf(entry.Subject)} in revolt against {world.NameOf(entry.Object)}",
                    false, entry.Subject, entry.Object);

            // ---- Offices and arms ----
            case EventKind.OfficeGranted when subject:
                return Tell(MomentKind.Office, 0.70,
                    $"{p.He} was made {entry.DataValue("office")} of {world.NameOf(Seat())}", true, entry.Object, Seat());
            case EventKind.OfficeRevoked when subject:
                return Tell(MomentKind.Office, 0.80,
                    $"{p.He} was stripped of the office of {entry.DataValue("office")}", true, entry.Object);
            case EventKind.OfficePassedOver when subject && someone:
                return Tell(MomentKind.Office, 0.75,
                    $"{p.He} was passed over for the office of {entry.DataValue("office")}, which went to {name}",
                    false, other, entry.Location);
            case EventKind.RankGranted when subject:
                // Being enlisted turns nobody's life. Being given men to lead may.
                RankStep? step = figure.Service.Find(item => item.Year == entry.Year && item.Title == entry.DataValue("rank"));
                return Tell(MomentKind.Arms, step is { Rank: >= MilitaryRank.FileLeader } ? 0.55 : 0.20,
                    $"{p.He} was raised to {entry.DataValue("rank")} in the army of {name}", false, entry.Object);
            case EventKind.BattleFought:
                return Battle();
            case EventKind.FigureWounded when subject:
                return Tell(MomentKind.Hardship, 0.55, entry.Object.Kind == EntityKind.Battle
                    ? $"{p.He} was wounded at the {name}"
                    : $"{p.He} was hurt at {name}", false, entry.Object, entry.Location);
            case EventKind.SettlementSacked when !subject:
                return Tell(MomentKind.War, 0.70, IsNamed("captain")
                    ? $"{p.He} sacked {world.NameOf(entry.Subject)}"
                    : $"{p.He} was in {world.NameOf(entry.Subject)} when it was sacked by {world.NameOf(entry.Object)}",
                    false, entry.Subject, entry.Object);
            case EventKind.SettlementOccupied when IsNamed("captain"):
                return Tell(MomentKind.War, 0.70,
                    $"{p.He} took {world.NameOf(entry.Subject)} and held it under arms", false, entry.Subject);
            case EventKind.WarDeclared when IsNamed("ruler"):
                return Tell(MomentKind.War, 0.75,
                    $"{p.He} led {world.NameOf(entry.Subject)} into the {place}",
                    false, entry.Subject, entry.Location, entry.Object);
            case EventKind.WarJoined when !subject:
                return Tell(MomentKind.War, 0.60,
                    $"{p.He} led {world.NameOf(entry.Subject)} into the {world.NameOf(entry.Object)}",
                    false, entry.Subject, entry.Object, entry.Location);

            // ---- House and home ----
            case EventKind.DynastyFounded when obj:
                return Tell(MomentKind.House, 0.80,
                    $"{p.He} founded the {name} house at {place}", false, entry.Subject, entry.Location);
            case EventKind.SettlementFounded when !subject:
                return Tell(MomentKind.House, 0.85,
                    $"{p.He} founded {world.NameOf(entry.Subject)}", false, entry.Subject, entry.Object);
            case EventKind.RegionClaimed when IsNamed("ruler"):
                return Tell(MomentKind.House, 0.30,
                    $"{p.He} claimed {world.NameOf(entry.Subject)} for {world.NameOf(entry.Object)}",
                    false, entry.Subject, entry.Object);
            case EventKind.FigureDied when !subject:
                return Death();
            case EventKind.GuardianAssigned when someone && (subject || obj):
                return Tell(MomentKind.Care, subject ? 0.45 : 0.60, subject
                    ? $"{p.He} took {name} into {p.His} care"
                    : $"{p.He} was taken into the care of {name}", false, other, entry.Location);
            case EventKind.FigureMoved when subject && placed:
                return Tell(MomentKind.Road, 0.15, $"{p.He} moved to {place}", false, entry.Location);

            // ---- Quarrels ----
            case EventKind.DisputeOpened when someone && (subject || obj):
                return Tell(MomentKind.Quarrel, 0.60,
                    $"{p.He} fell out with {name}, over {entry.DataValue("cause")}", false, other, entry.Location);
            case EventKind.DuelFought when someone && (subject || obj):
                return Tell(MomentKind.Quarrel, 0.90, subject
                    ? $"{p.He} fought {name} and {(entry.DataValue("result") == "killed" ? "killed" : "wounded")} {Pronouns.Of(world.Figures[other]).Him}"
                    : $"{p.He} fought {name} and was beaten", false, other, entry.Location);
            case EventKind.FriendshipBetrayed when someone && (subject || obj):
                return Tell(MomentKind.Quarrel, 0.85, subject
                    ? $"{p.He} turned on {p.His} friend {name}"
                    : $"{p.His} friend {name} turned on {p.Him}", false, other);
            case EventKind.SpouseBetrayed when someone && (subject || obj):
                string tie = world.Figures[other].Sex == Sex.Female ? "wife" : "husband";
                return Tell(MomentKind.Quarrel, 0.85, subject
                    ? $"{p.He} turned on {p.His} {tie}, {name}"
                    : $"{p.His} {tie}, {name}, turned on {p.Him}", false, other);
            case EventKind.ConspiracyExposed or EventKind.ConspiracyAttempted:
                return Plot();

            // ---- Faith, letters and trades ----
            case EventKind.ReligionFounded when obj:
                return Tell(MomentKind.Faith, 0.95,
                    $"{p.He} first preached the faith of the {name}", false, entry.Subject, entry.Location);
            case EventKind.StateFaithChanged when IsNamed("ruler"):
                return Tell(MomentKind.Faith, 0.80,
                    $"{p.He} gave {world.NameOf(entry.Subject)} the faith of the {world.NameOf(entry.Object)}",
                    false, entry.Subject, entry.Object);
            case EventKind.ApparitionRecorded when subject:
                return Tell(MomentKind.Sky, 0.45,
                    $"{p.He} saw {entry.DataValue("grade")} over {place} and wrote it down", false, entry.Location);
            case EventKind.SkyClaimMade when subject:
                return Tell(MomentKind.Sky, 0.50,
                    $"{p.He} said of a comet {entry.DataValue("reading")}", false, entry.Object, entry.Location);
            case EventKind.SkyClaimConfirmed when subject:
                return Tell(MomentKind.Sky, 0.60, $"a comet came back as {p.He} had said it would", false, entry.Object);
            case EventKind.SkyClaimRefuted when subject:
                return Tell(MomentKind.Sky, 0.60, $"a comet did not come back as {p.He} had said it would", false, entry.Object);
            case EventKind.OccupationTaken when subject:
                return Tell(MomentKind.Craft, 0.40,
                    $"{p.He} turned to {entry.DataValue("occupation")}", false, entry.Location);
            case EventKind.CraftAdvanced when subject:
                bool master = entry.DataValue("grade")?.StartsWith("master", StringComparison.Ordinal) == true;
                return Tell(MomentKind.Craft, master ? 0.60 : 0.30,
                    $"{p.He} was made a {entry.DataValue("grade")} at {place}", false, entry.Location);
            case EventKind.WorkRaised when subject:
                return Tell(MomentKind.Craft, 0.70,
                    $"{p.He} was master of the works at {place}", false, entry.Object, entry.Location);

            // ---- The road ----
            case EventKind.JourneyMade when subject && placed && Road() is { } road:
                return Tell(MomentKind.Road, road.Weight, road.Clause, false,
                    new[] { entry.Location }.Concat(entry.Extra ?? Array.Empty<EntityId>()).ToArray());
            case EventKind.JourneyWaylaid when subject && placed:
                return Tell(MomentKind.Hardship, 0.55,
                    $"{p.He} came to grief on the road to {place}", false, entry.Location);

            // ---- Hard years, and things ----
            case EventKind.DisasterStruck when !subject:
                return Tell(MomentKind.Hardship, 0.60,
                    $"{p.He} lived through {entry.DataValue("kind")} at {world.NameOf(entry.Subject)}",
                    false, entry.Subject);
            case EventKind.PlagueAttended when obj:
                return Tell(MomentKind.Hardship, 0.60,
                    $"{p.He} tended the sick of {world.NameOf(entry.Subject)} when the {entry.DataValue("name")} came",
                    false, entry.Subject);
            case EventKind.ArtifactGiven when obj:
                return Tell(MomentKind.Treasure, 0.35,
                    $"the {world.NameOf(entry.Subject)} came to {p.Him}", false, Things());
            case EventKind.ArtifactFound or EventKind.ArtifactRecovered when obj:
                return Tell(MomentKind.Treasure, 0.60,
                    $"{p.He} found the {world.NameOf(entry.Subject)}", false, Things());
            default:
                return null;
        }

        LifeMoment Tell(MomentKind kind, double weight, string clause, bool dated, params EntityId[] named) =>
            new(entry.Year, entry.Id, kind, weight, clause, named, dated);

        EntityId[] Things() => new[] { entry.Subject, entry.Location }
            .Concat(entry.Extra ?? Array.Empty<EntityId>()).ToArray();

        // A governor is given a town by a realm, and it is the town that was theirs.
        EntityId Seat()
        {
            OfficeHolding? post = figure.Offices.Find(office =>
                office.FromYear == entry.Year && office.Title == entry.DataValue("office"));
            return post is not null && world.Settlements.Contains(post.ScopeId) ? post.ScopeId : entry.Object;
        }

        // Several people can be on one line. The one it is about is named in its data.
        bool IsNamed(string role) => !subject && entry.DataValue(role) == figure.FullName;

        LifeMoment? Battle()
        {
            CampaignMemory? service = figure.Campaigns.Find(item => item.BattleId == entry.Subject);
            if (service is null || service.Role == CampaignRole.Ruled) return null;

            string battle = world.NameOf(entry.Subject);
            string deed = service.Role switch
            {
                CampaignRole.Commanded => $"{p.He} commanded at the {battle}",
                CampaignRole.EnduredSiege => $"{p.He} was inside the walls at the {battle}",
                _ => $"{p.He} fought at the {battle}",
            };
            return Tell(
                MomentKind.War,
                service.Role == CampaignRole.Commanded ? 0.85 : 0.65,
                entry.Object.IsNone ? deed : $"{deed}, which {world.NameOf(entry.Object)} won",
                false,
                entry.Subject, entry.Object, entry.Location, service.WarId);
        }

        LifeMoment? Death()
        {
            if (!world.Figures.Contains(entry.Subject)) return null;

            string dead = world.NameOf(entry.Subject);
            if (IsNamed("suspect"))
            {
                return Tell(MomentKind.Plot, 0.95, $"{p.He} was named in the death of {dead}", false, entry.Subject);
            }

            if (Kinship(figure, world.Figures[entry.Subject]) is not { } kin) return null;

            return Tell(MomentKind.Loss, kin.Weight, $"{p.He} lost {p.His} {kin.Tie}, {dead}", false, entry.Subject);
        }

        // A conspiracy names everybody it touched, and some of them were used without knowing it or
        // gave it away. Neither is said here, because the court did not say it either.
        LifeMoment? Plot()
        {
            string leader = world.NameOf(entry.Subject);
            string target = world.NameOf(entry.Object);
            bool failed = entry.Kind == EventKind.ConspiracyAttempted;
            if (subject)
            {
                return Tell(MomentKind.Plot, 0.95, failed
                    ? $"{p.He} moved against {target} and failed"
                    : $"{p.His} plot against {target} was found out", false, entry.Object, entry.Location);
            }

            if (obj)
            {
                return Tell(MomentKind.Plot, 0.90, failed
                    ? $"{p.He} came through an attempt by {leader}"
                    : $"a plot by {leader} against {p.Him} was found out", false, entry.Subject, entry.Location);
            }

            bool willing = figure.Plots.Exists(plot =>
                known.Knows(plot)
                && plot.LeaderId == entry.Subject
                && plot.PublicYear == entry.Year
                && plot.BetrayerId != figure.Id
                && plot.Members.Exists(member => member.FigureId == figure.Id && member.Witting));
            return willing
                ? Tell(MomentKind.Plot, 0.90,
                    $"{p.He} was named in a plot by {leader} against {target}",
                    false, entry.Subject, entry.Object, entry.Location)
                : null;
        }

        (double Weight, string Clause)? Road()
        {
            string? voice = entry.DataValue(Narration.VoiceDataKey);
            return entry.DataValue("kind") switch
            {
                nameof(JourneyKind.Pilgrimage) => (0.50, $"{p.He} went on pilgrimage to {place}"),
                nameof(JourneyKind.Trade) when voice is "trade" or "tradeclose" =>
                    (0.50, $"{p.He} made a lasting trade with {place}"),
                nameof(JourneyKind.Trade) => (0.25, $"{p.He} went to trade at {place}"),
                nameof(JourneyKind.Mission) => (0.40, $"{p.He} went to preach at {place}"),
                nameof(JourneyKind.Visit) => (0.40, $"{p.He} was a guest at {place}"),
                nameof(JourneyKind.Voyage) => (0.25, $"{p.He} sailed to {place}"),
                nameof(JourneyKind.Wandering) => (0.35, $"{p.He} went to {place} to look for work"),
                _ => null,
            };
        }
    }

    private static (string Tie, double Weight)? Kinship(Figure figure, Figure dead)
    {
        bool woman = dead.Sex == Sex.Female;
        if (figure.SpouseIds.Contains(dead.Id)) return (woman ? "wife" : "husband", 0.70);
        if (figure.ChildIds.Contains(dead.Id)) return (woman ? "daughter" : "son", 0.62);
        if (figure.Parents().Contains(dead.Id)) return (woman ? "mother" : "father", 0.50);
        if (figure.Parents().Any(parent => dead.Parents().Contains(parent)))
        {
            return (woman ? "sister" : "brother", 0.42);
        }

        return null;
    }
}
