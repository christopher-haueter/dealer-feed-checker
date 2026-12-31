# Dealer feed checker

It reads a car dealer's CSV file, matches its columns to a listing spec and marks every problem. When the next file's columns change, it stops and suggests a new match.

[Try it](https://christopherhaueter.com/feed-checker/try/?from=github) or read [the choices behind it](https://christopherhaueter.com/feed-checker/?from=github).

**Made up:** the dealer, cars, VINs, links and files. The field names and rules follow a public car listing specification.

**Who did what:** AI coding agents suggested the approach and wrote the code and the tests. I chose to build it, and I decide what goes online. In the page itself, Claude's only part is three column suggestions for the sample file, written in advance and marked. There are no live AI calls and no key.

## The sample

Day 1 is a messy first file. On day 2 four columns have new names. On day 3 the names are the same, but the miles are now kilometers. You can also open your own CSV, which stays in the browser.

## Run it

Needs Node 22.18 or later.

```
npm install
npm test
npm run typecheck
npm run build
```

Then open `dist/index.html`. `npm run samples` rebuilds the made-up files.

## What it doesn't do

It doesn't fetch files, store anything on a server, open the photo links or look up VINs. It forgets everything on reload. It reads CSV and similar text files only, up to 5 MB and 5,000 cars. It has only been tested on files made for it.
