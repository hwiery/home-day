# Home Day

Promise money for one rescue animal now. Pay it on the day the animal goes home.

An entry for the PetFinder.my AI Fur Good hackathon on Kaggle. It is not an official PetFinder.my service. Every animal and shelter in the demo is made up, and no real money moves.

**Demo:** https://hwiery.github.io/home-day/

## What is here

- `site/`: the whole product. Static files, no server. `engine.js` runs the model in the browser, `model.json` holds its coefficients.
- `notebook/home-day.ipynb`: data, baselines, validation, error analysis and export.
- `model/`: the same steps as scripts.
- `test/`: checks for the browser engine.

## Run it

```
npm test
npm start        # serves site/ on port 8931
```

## Refit it

The competition data is not in this repository. Join the competition on Kaggle, unpack `petfinder-adoption-prediction` into `data/raw/`, then:

```
uv run --python 3.12 --with lightgbm --with scikit-learn --with pandas python model/cv.py
```

Follow with `portfolio.py`, `match.py`, `fraud.py`, `export.py` and `results.py` in the same way. The first test, which compares the browser with Python, runs only after `export.py`.

## Use your own animals

Replace `site/pets.json` and the pictures in `site/pets/`. A live version also needs a payment provider that can store a card and charge it later, a small database for promises, and a way for adopters to confirm.

## Licences

Code: MIT. Text: CC BY 4.0. Figtree font: SIL OFL 1.1. Adoption data: PetFinder.my, used under the competition rules and not included. Pet pictures were generated with Z-Image.
