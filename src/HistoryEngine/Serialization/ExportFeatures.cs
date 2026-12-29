using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What the optional features add to a world file. Absent without them, and each part without its own.</summary>
public sealed record ExportFeatures
{
    public ExportLand? Land { get; init; }

    public ExportMines? Mines { get; init; }

    public ExportClimate? Climate { get; init; }

    public ExportHerds? Herds { get; init; }

    public ExportMarkets? Markets { get; init; }

    public ExportVassals? Vassals { get; init; }

    public ExportLearning? Learning { get; init; }

    public ExportHeresies? Heresies { get; init; }

    public ExportTownFires? TownFires { get; init; }

    public ExportOmens? Omens { get; init; }

    public ExportRuins? Ruins { get; init; }

    public ExportReclaim? Reclaim { get; init; }

    public ExportRumours? Rumours { get; init; }

    public ExportLegends? Legends { get; init; }

    public ExportSecrets? Secrets { get; init; }

    public ExportCustoms? Customs { get; init; }

    public ExportNature? Nature { get; init; }

    public ExportTravel? Travel { get; init; }

    public ExportPapers? Papers { get; init; }

    public ExportRefugees? Refugees { get; init; }

    public ExportNomads? Nomads { get; init; }

    public ExportHardSeasons? HardSeasons { get; init; }

    public ExportSupply? Supply { get; init; }

    public ExportDemography? Demography { get; init; }

    public ExportHordes? Hordes { get; init; }

    internal static ExportFeatures? Of(WorldState world)
    {
        WorldFeatures on = world.Config.Features;
        if (on == WorldFeatures.None) return null;
        return new ExportFeatures
        {
            Land = on.HasFlag(WorldFeatures.Land) ? ExportLand.Of(world) : null,
            Mines = on.HasFlag(WorldFeatures.Mines) ? ExportMines.Of(world) : null,
            Climate = on.HasFlag(WorldFeatures.Climate) ? ExportClimate.Of(world) : null,
            Herds = on.HasFlag(WorldFeatures.Herds) ? ExportHerds.Of(world) : null,
            Markets = on.HasFlag(WorldFeatures.Markets) ? ExportMarkets.Of(world) : null,
            Vassals = on.HasFlag(WorldFeatures.Vassals) ? ExportVassals.Of(world) : null,
            Learning = on.HasFlag(WorldFeatures.Learning) ? ExportLearning.Of(world) : null,
            Heresies = on.HasFlag(WorldFeatures.Heresies) ? ExportHeresies.Of(world) : null,
            TownFires = on.HasFlag(WorldFeatures.TownFires) ? ExportTownFires.Of(world) : null,
            Omens = on.HasFlag(WorldFeatures.Omens) ? ExportOmens.Of(world) : null,
            Ruins = on.HasFlag(WorldFeatures.Ruins) ? ExportRuins.Of(world) : null,
            Reclaim = on.HasFlag(WorldFeatures.Reclaim) ? ExportReclaim.Of(world) : null,
            Rumours = on.HasFlag(WorldFeatures.Rumours) ? ExportRumours.Of(world) : null,
            Legends = on.HasFlag(WorldFeatures.Legends) ? ExportLegends.Of(world) : null,
            Secrets = on.HasFlag(WorldFeatures.Secrets) ? ExportSecrets.Of(world) : null,
            Customs = on.HasFlag(WorldFeatures.Customs) ? ExportCustoms.Of(world) : null,
            Nature = on.HasFlag(WorldFeatures.Nature) ? ExportNature.Of(world) : null,
            Travel = on.HasFlag(WorldFeatures.Travel) ? ExportTravel.Of(world) : null,
            Papers = on.HasFlag(WorldFeatures.Papers) ? ExportPapers.Of(world) : null,
            Refugees = on.HasFlag(WorldFeatures.Refugees) ? ExportRefugees.Of(world) : null,
            Nomads = on.HasFlag(WorldFeatures.Nomads) ? ExportNomads.Of(world) : null,
            HardSeasons = on.HasFlag(WorldFeatures.HardSeasons) ? ExportHardSeasons.Of(world) : null,
            Supply = on.HasFlag(WorldFeatures.MovedGoods) ? ExportSupply.Of(world) : null,
            Demography = on.HasFlag(WorldFeatures.BirthsAndDeaths) ? ExportDemography.Of(world) : null,
            Hordes = on.HasFlag(WorldFeatures.Hordes) ? ExportHordes.Of(world) : null,
        };
    }
}
