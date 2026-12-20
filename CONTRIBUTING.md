# Submit a plugin

Send one pull request per plugin, from the GitHub account that owns it.

## Before you start

Your plugin needs a public release:

- **Git:** a public repository with a version tag such as `v1.2.3`. If one
  repository holds several plugins, use `<plugin>/v1.2.3`.
- **npm:** a package published to npmjs.com, with its built files included.

Its `package.json` needs `bb.name`, `bb.description` and an `engines.bb`
version range. Install that release in Zeph and try it before you submit.

## Add your listing

1. Fork this repository and make a branch.
2. Create `entries/<plugin-id>.json`. The plugin ID is your package name
   without its scope and without `bb-plugin-`. `@acme/bb-plugin-notes` becomes
   `notes`.
3. Add an icon, a long description and, if your plugin has a screen,
   screenshots.
4. Run the checks and open the pull request.

```json
{
  "id": "notes",
  "displayName": "Notes",
  "description": "Keeps project notes beside each thread. Notes sync between your machines.",
  "icon": { "url": "./icons/notes-1234abcd.svg" },
  "screenshots": ["./screenshots/notes/overview.png"],
  "overview": "./overview/notes.md",
  "tags": ["notes", "markdown"],
  "author": { "name": "Acme", "github": "acme" },
  "category": "thread-content",
  "source": {
    "git": {
      "url": "https://github.com/acme/bb-plugin-notes.git",
      "range": "^1.2.3"
    }
  }
}
```

| Field | Rule |
| --- | --- |
| `description` | The first sentence says what the user gets. Name any paid account, outside service or separate install. |
| `icon` | An SVG, PNG or WebP file up to 256 KB, named `<plugin-id>-<first 8 characters of its SHA-256>`. An SVG takes the colour of the text around it, so use one colour. You can also use the name of one of the app's built-in icons. |
| `screenshots` | Up to six PNG, JPEG or WebP files, at least 1200 pixels wide and up to 2 MB each. |
| `overview` | Markdown, up to 4000 characters. No HTML, images, tables or task lists. Links must be `https`. |
| `tags` | Up to ten, lowercase, with hyphens between words. |
| `author.github` | The account that opens the pull request. Only that account can change the listing later. |
| `category` | One ID from [marketplace.base.json](marketplace.base.json). |

Get the icon's hash with `shasum -a 256 icon.svg`.

### Source

| Release | `source` |
| --- | --- |
| Git, follows new versions | `{ "git": { "url": "…", "range": "^1.2.3" } }` |
| Git, one plugin of several | add `"subdir": "plugins/notes"` and `"tagPrefix": "notes/"` |
| Git, one fixed version | `{ "git": { "url": "…", "ref": "v1.2.3" } }` |
| npm | `{ "npm": { "package": "@acme/bb-plugin-notes", "range": "^1.2.3" } }` |

## Run the checks

You need Node.js 22 or newer.

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

`build` checks the files. `check` reads the released plugin and confirms that
its ID matches. Neither runs your plugin's code. The same checks run on your
pull request.

## Review

A maintainer reads the listing and the released code. We list a plugin when:

- it does what the listing says, and installs and works;
- it states the services, accounts and permissions it needs;
- it does not hide code, collect data without saying so, or pretend to be
  someone else;
- its text and images are yours to use.

## Change or remove a listing

A new release inside your version range needs no pull request. For anything
else, such as a new description or a wider range, open a pull request from the
same account. Delete your files to remove the listing. People who installed the
plugin keep it.

Maintainers can remove a listing that breaks these rules.
