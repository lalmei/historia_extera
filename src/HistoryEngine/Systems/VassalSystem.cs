using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Realms under other realms, and companies that fight for pay. Runs only with <see cref="WorldFeatures.Vassals"/>.</summary>
/// <remarks>
/// <para><b>Right after diplomacy.</b> Neighbours have judged each other and declared what they were going
/// to declare, so what is left is the realm that would rather swear than fight, and the one that has had
/// enough of swearing. An oath won by a war is not made here: the peace makes it, see
/// <see cref="Vassalage.SwearsAfter"/>.</para>
///
/// <para>Each realm, oath and company rolls on a stream of its own, so one more of them moves nobody
/// else's luck.</para>
/// </remarks>
public sealed class VassalSystem : ISystem
{
    /// <summary>How many times stronger a neighbour must be to be sworn to without a war.</summary>
    private const double FearedRatio = 2.6;

    /// <summary>How near it must be.</summary>
    private const double FearedDistance = 1100.0;

    /// <summary>The yearly chance that a realm with every reason to swear does.</summary>
    private const double SubmissionChance = 0.02;

    /// <summary>The yearly chance that an ordinary vassal under an ordinary overlord stops paying.</summary>
    private const double RefusalChance = 0.02;

    /// <summary>For how long an oath is kept before anybody thinks better of it.</summary>
    private const int YearsKept = 5;

    /// <summary>For how many years a new ruler is still the one who might do otherwise.</summary>
    private const int NewReign = 5;

    /// <summary>The share of an overlord's strength past which it no longer answers a refusal with a war.</summary>
    private const double WorthFighting = 0.85;

    private const int YearsBeforeAnnexing = 30;

    private const double AnnexationRatio = 3.0;

    private const double AnnexationChance = 0.008;

    public string Name => "vassals";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        VassalState state = world.Features.Vassals ??= new VassalState();
        IRng rng = world.Root.Fork(Name, year);

        SettleDefiance(world, state, year);

        // Copied: what is decided about one oath may open a war, and close or open another.
        foreach (Homage homage in new List<Homage>(state.Homages))
        {
            if (homage.IsOpen) Review(world, homage, year, rng.Fork("oath", homage.VassalId.ToDiscriminator()));
        }

        foreach (Civilization realm in new List<Civilization>(world.ActiveCivilizations()))
        {
            ConsiderSwearing(world, realm, year, rng.Fork("realm", realm.Id.ToDiscriminator()));
        }

        Vassalage.CountTribute(world);
        Companies.Tick(world, state, year, rng);
    }

    /// <summary>Tells how a war over tribute ended, once it has: a vassal that did not swear again is free.</summary>
    private static void SettleDefiance(WorldState world, VassalState state, int year)
    {
        foreach (Homage homage in state.Homages)
        {
            if (homage.End != HomageEnd.Defied || homage.DefianceSettled) continue;
            War war = world.Wars[homage.DefianceWarId];
            if (war.IsActive) continue;

            homage.DefianceSettled = true;
            if (world.Civilizations[homage.VassalId].IsActive
                && world.Civilizations[homage.OverlordId].IsActive
                && Vassalage.OverlordOf(world, homage.VassalId) != homage.OverlordId)
            {
                Vassalage.Freed(world, homage, year, "having held its own in the war");
            }
        }
    }

    /// <summary>What a vassal and its overlord make of their oath this year.</summary>
    private static void Review(WorldState world, Homage homage, int year, IRng rng)
    {
        Civilization vassal = world.Civilizations[homage.VassalId];
        Civilization overlord = world.Civilizations[homage.OverlordId];
        if (year - homage.Since < YearsKept) return;
        if (vassal.CurrentRulerId.IsNone || Vassalage.IsFighting(world, vassal.Id)) return;

        bool busy = Vassalage.IsFighting(world, overlord.Id);
        double might = Diplomacy.Levy(world, overlord) * (1.0 - (0.5 * overlord.Fortunes.Weariness)) * (busy ? 0.6 : 1.0);
        double share = Diplomacy.Levy(world, vassal) / Math.Max(1.0, might);

        Figure ruler = world.Figures[vassal.CurrentRulerId];
        double pride = ruler.Disposition.Values.Aggression;
        bool freshly = year - vassal.RulerSinceYear < NewReign && vassal.RulerSinceYear > homage.Since;

        // What a vassal weighs: how strong it is beside its overlord, and who is asking the question.
        double chance = RefusalChance * (0.3 + (2.2 * DetMath.Clamp(share, 0.0, 1.5))) * DetMath.Lerp(0.3, 1.9, pride);
        if (freshly && pride > 0.55) chance *= 1.8;
        if (overlord.CurrentRulerId.IsNone || !overlord.RegentId.IsNone) chance *= 1.5;
        if (vassal.CultureId == overlord.CultureId) chance *= 0.7;
        if (vassal.StateReligionId != overlord.StateReligionId) chance *= 1.3;

        if (rng.Fork("refuse").Chance(chance))
        {
            string cause = busy ? "its overlord being busy with another war"
                : share > WorthFighting ? "being no longer the weaker of the two"
                : freshly && pride > 0.55 ? "under a ruler too proud to pay"
                : "having paid long enough";
            Refuse(world, homage, vassal, overlord, cause, answers: !busy && share <= WorthFighting, year, rng);
            return;
        }

        if (busy || year - homage.Since < YearsBeforeAnnexing || share * AnnexationRatio > 1.0) return;
        if (overlord.CurrentRulerId.IsNone) return;

        bool heirless = !Succession.HasHeir(world, vassal);
        double joins = AnnexationChance
            * (vassal.CultureId == overlord.CultureId ? 1.6 : 0.7)
            * (Diplomacy.Relation(vassal, overlord) > 0.0 ? 1.4 : 0.7)
            * (heirless ? 2.0 : 1.0);
        if (rng.Fork("annex").Chance(joins))
        {
            Vassalage.Annex(
                world, homage, heirless ? "its throne having no heir" : "its people long used to it", year);
        }
    }

    private static void Refuse(
        WorldState world, Homage homage, Civilization vassal, Civilization overlord, string cause, bool answers,
        int year, IRng rng)
    {
        var data = Chronicle.Data(("years", Chronicle.Years(year - homage.Since)), ("cause", cause));
        world.NamePerson(data, "ruler", vassal.CurrentRulerId);
        world.Chronicle.Record(
            year, EventKind.TributeRefused, vassal.Id, obj: overlord.Id,
            extra: new[] { vassal.CurrentRulerId }, data: data);

        double temper = world.ValuesFor(overlord).Aggression;
        War? war = null;
        Vassalage.Close(world, homage, HomageEnd.Freed, year);
        if (answers
            && !overlord.CurrentRulerId.IsNone
            && overlord.Population >= DiplomacySystem.MinimumWarPopulation
            && rng.Fork("answer").Chance(DetMath.Lerp(0.35, 0.95, temper)))
        {
            war = DiplomacySystem.DeclareOn(world, overlord, vassal, CasusBelli.Homage, year, rng.Fork("war"));
        }

        if (war is null)
        {
            Vassalage.Freed(world, homage, year, "its overlord doing nothing about it");
            return;
        }

        homage.End = HomageEnd.Defied;
        homage.DefianceWarId = war.Id;
    }

    /// <summary>Whether a weak realm would rather belong to somebody than be taken by somebody.</summary>
    private static void ConsiderSwearing(WorldState world, Civilization realm, int year, IRng rng)
    {
        if (!realm.IsActive || realm.CurrentRulerId.IsNone || realm.CapitalId.IsNone) return;
        if (Vassalage.IsWritten(world, realm.Id)) return;
        if (Vassalage.OathOf(world, realm.Id) is not null || Vassalage.SwornTo(world, realm.Id).Count > 0) return;
        if (Vassalage.IsFighting(world, realm.Id)) return;
        if (world.ReachOf(realm.Id, year) is not { } reach) return;

        int mine = Diplomacy.Levy(world, realm);
        Civilization? threat = null;
        Civilization? shield = null;
        double worst = Diplomacy.HostilityThreshold;
        double best = 0.10;

        foreach (KeyValuePair<EntityId, double> contact in reach)
        {
            Civilization other = world.Civilizations[contact.Key];
            if (!other.IsActive || contact.Value > FearedDistance) continue;
            if (Diplomacy.Levy(world, other) < mine * FearedRatio) continue;

            double ofUs = Diplomacy.Relation(other, realm);
            if (ofUs <= worst)
            {
                worst = ofUs;
                threat = other;
            }

            double ofThem = Diplomacy.Relation(realm, other);
            if (ofThem >= best && MaySwearTo(world, realm, other))
            {
                best = ofThem;
                shield = other;
            }
        }

        // Nobody swears to anybody without somebody to be afraid of.
        if (threat is null) return;

        Civilization? lord = shield ?? (MaySwearTo(world, realm, threat) ? threat : null);
        if (lord is null) return;

        double pride = world.Figures[realm.CurrentRulerId].Disposition.Values.Aggression;
        if (!rng.Chance(SubmissionChance * DetMath.Lerp(1.6, 0.2, pride))) return;

        Vassalage.Swear(
            world, realm, lord,
            lord == threat ? HomageCause.Afraid : HomageCause.Sheltered,
            year, EntityId.None,
            lord == threat ? "rather than wait to be attacked" : "for want of a shield against " + threat.Name);
    }

    private static bool MaySwearTo(WorldState world, Civilization realm, Civilization lord) =>
        !lord.CurrentRulerId.IsNone
        && !Vassalage.IsWritten(world, lord.Id)
        && Vassalage.OathOf(world, lord.Id) is null
        && Vassalage.SwornTo(world, lord.Id).Count < Vassalage.MostVassals
        && !Diplomacy.TruceHolds(realm, lord, world.Year);
}
