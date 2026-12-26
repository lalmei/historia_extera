using System.Text.Json;
using System.Text.Json.Serialization;

namespace HistoryEngine.Entities;

/// <summary>
/// A people's own words for its offices, its army ranks and its careers in letters. A word left out keeps the one its form of
/// government implies.
/// </summary>
/// <remarks>
/// Vocabulary only, like the tables it stands in for: systems branch on <see cref="OfficeKind"/>
/// <see cref="MilitaryRank"/> and <see cref="LettersRung"/>, never on these.
/// </remarks>
public sealed record CultureTitles
{
    public string? Ruler { get; init; }

    public string? Regent { get; init; }

    public string? Consort { get; init; }

    public string? Marshal { get; init; }

    public string? HighPriest { get; init; }

    public string? Governor { get; init; }

    public string? GuildMaster { get; init; }

    public string? Recruit { get; init; }

    public string? Soldier { get; init; }

    public string? FileLeader { get; init; }

    public string? Captain { get; init; }

    public string? Commander { get; init; }

    public string? Copyist { get; init; }

    public string? Secretary { get; init; }

    public string? LibraryKeeper { get; init; }

    public string? UniversityMaster { get; init; }

    public string? Rector { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    public string? For(OfficeKind office) => office switch
    {
        OfficeKind.Ruler => Ruler,
        OfficeKind.Regent => Regent,
        OfficeKind.Consort => Consort,
        OfficeKind.Marshal => Marshal,
        OfficeKind.HighPriest => HighPriest,
        OfficeKind.Governor => Governor,
        OfficeKind.GuildMaster => GuildMaster,
        _ => null,
    };

    public string? For(MilitaryRank rank) => rank switch
    {
        MilitaryRank.Recruit => Recruit,
        MilitaryRank.Soldier => Soldier,
        MilitaryRank.FileLeader => FileLeader,
        MilitaryRank.Captain => Captain,
        MilitaryRank.Commander => Commander,
        _ => null,
    };

    public string? For(LettersRung rung) => rung switch
    {
        LettersRung.Copyist => Copyist,
        LettersRung.Secretary => Secretary,
        LettersRung.Keeper => LibraryKeeper,
        LettersRung.Master => UniversityMaster,
        LettersRung.Rector => Rector,
        _ => null,
    };
}
