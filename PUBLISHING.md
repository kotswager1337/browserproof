# Publishing BrowserProof

BrowserProof is a standalone project inside a workspace containing other projects. Use the contents of the BrowserProof folder as the root of its own GitHub repository. The current changelog records local versions. The release-note files in `docs/releases/` are ready to use as GitHub Release descriptions.

1. Choose the owning GitHub account or organization and the repository URL. Add a link to its Issues tab in the README and confirm the private maintainer contact in `CODE_OF_CONDUCT.md`. Enable private vulnerability reporting and update `SECURITY.md` once the reporting form is available. Confirm that the existing MIT copyright attribution reflects the rights holder.
2. Export the publishable files to a clean standalone repository. Include `.github/`, source, tests, lockfile, license, community files, changelog, and the published release notes. The local `versions/INDEX.md` links to the full snapshots in the workspace. Publishable release notes live separately under `docs/releases/`. Keep generated artifacts, private notes, local evidence and full snapshots outside Git history.
3. If publishing both versions with tags, commit the source from `versions/v0.1.0` first and create an annotated `v0.1.0` tag at that commit. Commit the current 0.2.0 tree next and tag that commit `v0.2.0`. Use the real preparation dates and describe these as imports of verified local snapshots. If publishing only 0.2.0, tag that commit and leave 0.1.0 as local history.
4. After the owner publishes the repository, verify that GitHub detects the issue forms and that CI passes on a pull request. Open GitHub Releases and use the matching Git tag and notes for every published version. Update the changelog to reflect what was actually published.
5. To publish on npm as a separate step, confirm the package name or choose a scope, review `npm pack --dry-run`, and verify install and execution from the package published to the registry. Update any usage commands to reflect the actual package name.

[GitHub Releases documentation](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
