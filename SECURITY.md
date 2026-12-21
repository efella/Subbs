# Subbs security policy

| Version | Security fixes |
| --- | --- |
| 0.2.x | Supported |
| < 0.2 | Unsupported |

## Report a vulnerability

[Send a private vulnerability report](https://github.com/efella/Subbs/security/advisories/new) to the maintainer. Keep exploit details and sensitive files out of public issues and pull requests.

Include your Subbs version, Lite or Full edition, OS and architecture, FFmpeg version, impact and minimal reproduction steps. Remove private media, metadata and personal paths.

## Verify a download

Windows builds are unsigned. The Full macOS build uses ad-hoc signing. A matching checksum confirms the bytes match the published digest but does not establish publisher identity.

Download from [Subbs Releases](https://github.com/efella/Subbs/releases). Before opening the file, compare the entire SHA-256 value with the digest for that exact asset. For example, run one of these commands in the download folder.

- Windows PowerShell — `Get-FileHash .\Subbs_0.2.0_x64_ffmpeg-included.zip -Algorithm SHA256`
- macOS — `shasum -a 256 Subbs_0.2.0_aarch64.dmg`

For v0.2.0, GitHub provides asset digests directly. To list them with GitHub CLI, run `gh api repos/efella/Subbs/releases/tags/v0.2.0 --jq '.assets[] | [.name, .digest] | @tsv'`. If a release supplies a matching `.sha256` file, compare its hash too. Discard the download on any mismatch.

## Handle unfamiliar files

Even probing a video or subtitle can invoke a parser. Use up-to-date FFmpeg and ffprobe binaries from trusted sources, avoid elevated privileges and test unfamiliar media in isolation. Save to a separate file and keep the original until you verify the result.
