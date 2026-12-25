# Third-party notices

FountScreen itself is licensed under the Apache License 2.0 (see [LICENSE](LICENSE)). Third-party
components that are shipped or vendored are listed below, each with its own license. Entries are
added by the task that introduces a component.

Components that are only used to develop or test the program are never shipped; the ones whose
licence text has to travel with this repository are listed under "Dev-only and test material".

| Component | Version | License | Where |
|---|---|---|---|
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) (variable woff2), (c) 2020 The Plus Jakarta Sans Project Authors | variable font | SIL Open Font License 1.1; full text in [OFL.txt](src/fountscreen/assets/fonts/OFL.txt), shipped beside the font | `src/fountscreen/assets/fonts/` |

## Dev-only and test material (not shipped)

### nyousefi/Fountain

Test fixtures ported from the Fountain reference parser's `FountainTests` folder
(<https://github.com/nyousefi/Fountain>), in `tests/js/fixtures/fountain/nyousefi/`. The expected
types were translated from its tests. License: MIT.

```
Copyright (c) 2012 Nima Yousefi & John August

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to
deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
IN THE SOFTWARE.
```

### fountain-js 1.2.4

A devDependency used only as a second opinion by `tests/js/differential.test.js`
(<https://github.com/jonnygreenwald/fountain-js>). License: MIT.

```
The MIT License (MIT)

Copyright (c) 2020 Jonny Greenwald, Matt Daly

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
