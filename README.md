# Zeph plugin marketplace

The public list of community plugins for Zeph. Plugins listed here appear in
the app's plugin gallery and in `zeph plugin search`, under **Zeph Community**.

This repository holds listings only. Each plugin's code stays in its author's
own Git repository or npm package.

## Submit a plugin

Open a pull request that adds your listing. [CONTRIBUTING.md](CONTRIBUTING.md)
has the steps. An automatic check looks for mistakes, then a maintainer reads
the listing and the released code before merging it. Merged listings are
published within a few minutes, and the app picks them up within two hours.

In Zeph you can also ask an agent to "submit my plugin to the marketplace".

## Install a plugin

Find it in the app's plugin gallery, or use the command line:

```sh
zeph plugin search
zeph plugin install <plugin-id>@zeph-community
```

Plugins run with your permissions. Review covers the release we saw, and
authors can publish later releases without a new review. Install plugins from
authors you trust.

## Report a plugin

[Open a report](../../issues/new?template=report-plugin.yml) if a plugin is
harmful, broken or misleading. For a security problem, use **Report a
vulnerability** on the Security tab, which is private.

## How it works

| Path | What it holds |
| --- | --- |
| `entries/<plugin-id>.json` | One listing |
| `icons/` | Icons |
| `screenshots/<plugin-id>/` | Screenshots |
| `overview/<plugin-id>.md` | The long description |
| `marketplace.base.json` | The marketplace's name and categories |
| `reserved-plugin-ids.json` | IDs a listing cannot use |
| `schema/` | The listing format |
| `scripts/` | The checks and the build |

A merge to `main` builds one document, `v2/marketplace.json`, and publishes it
with GitHub Pages. It uses version 2 of bb's marketplace format, so bb can read
it too.

## Licence

The scripts and documentation are under the [MIT licence](LICENSE).
[NOTICE.md](NOTICE.md) credits bb. Each plugin has its own licence.
