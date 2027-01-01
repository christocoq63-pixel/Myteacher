"""Transforme supabase/content/*.txt (séries de vocabulaire) en script SQL.

Usage :  python supabase/build_content.py supabase/content/en_c1.txt supabase/migrations/008_contenu_anglais_c1.sql
Le script SQL peut être relancé après une correction : il met à jour les séries
sans toucher aux progrès des élèves.
"""

import re
import sys

SET_SIZES = (6, 8)  # débutants : séries plus courtes


def parse(path: str) -> list[dict]:
    sets: list[dict] = []
    for n, raw in enumerate(open(path, encoding="utf-8"), 1):
        line = raw.strip()
        if not line or line.startswith("//"):
            continue
        cells = [c.strip() for c in line.lstrip("# ").split("|")]
        if line.startswith("#"):
            set_id, kind, title = cells
            lang, level, _ = set_id.split("-")
            assert kind in ("word", "expression"), f"ligne {n} : genre inconnu"
            sets.append({"id": set_id, "lang": lang, "level": level.upper(), "kind": kind, "title": title, "items": []})
            continue
        assert len(cells) == 5, f"ligne {n} : 5 colonnes attendues, {len(cells)} trouvées"
        term, fr, definition, sentence, note = cells
        gaps = re.findall(r"\{([^}]+)\}", sentence)
        assert len(gaps) == 1, f"ligne {n} : il faut un seul {{mot}} à trouver"
        answer, *alts = gaps[0].split("/")
        sets[-1]["items"].append({
            "term": term, "fr": fr, "def": definition, "answer": answer, "alts": alts, "note": note or None,
            "sentence": re.sub(r"\{[^}]+\}", "___", sentence),
        })
    terms = [i["term"] for s in sets for i in s["items"]]
    assert len(terms) == len(set(terms)), f"doublons : {[t for t in terms if terms.count(t) > 1]}"
    for s in sets:
        assert len(s["items"]) in SET_SIZES, f"{s['id']} : {SET_SIZES} mots attendus, {len(s['items'])} trouvés"
        assert len({i["def"] for i in s["items"]}) == len(s["items"]), f"{s['id']} : définitions en double"
    return sets


def q(value) -> str:
    return "null" if value is None else "'" + str(value).replace("'", "''") + "'"


def main(source: str, target: str) -> None:
    sets = parse(source)
    out = [
        "-- MyTeacher : séries de vocabulaire et d'expressions. Fichier généré par supabase/build_content.py",
        f"-- depuis {source.replace(chr(92), '/')} : corriger ce fichier-là, pas celui-ci.",
        "-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 007.",
        "",
        "insert into public.vocab_sets (id, lang, level, kind, position, title) values",
        ",\n".join(
            f"  ({q(s['id'])}, {q(s['lang'])}, {q(s['level'])}, {q(s['kind'])}, {i}, {q(s['title'])})" for i, s in enumerate(sets, 1)
        ),
        "on conflict (id) do update set lang = excluded.lang, level = excluded.level, kind = excluded.kind,",
        "  position = excluded.position, title = excluded.title;",
        "",
        "insert into public.vocab_items (id, set_id, position, term, translation_fr, definition, sentence, answer, alternatives, note) values",
    ]
    rows = []
    for s in sets:
        for n, i in enumerate(s["items"], 1):
            alts = "array[" + ", ".join(q(a) for a in i["alts"]) + "]" if i["alts"] else "'{}'::text[]"
            rows.append(
                f"  ({q(s['id'] + '-' + str(n))}, {q(s['id'])}, {n}, {q(i['term'])}, {q(i['fr'])}, {q(i['def'])}, "
                f"{q(i['sentence'])}, {q(i['answer'])}, {alts}, {q(i['note'])})"
            )
    out += [
        ",\n".join(rows),
        "on conflict (id) do update set position = excluded.position, term = excluded.term, translation_fr = excluded.translation_fr,",
        "  definition = excluded.definition, sentence = excluded.sentence, answer = excluded.answer,",
        "  alternatives = excluded.alternatives, note = excluded.note;",
        "",
        "-- Contrôle.",
        "select (select count(*) from public.vocab_sets) as series, (select count(*) from public.vocab_items) as mots;",
        "",
    ]
    with open(target, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(out))
    print(len(sets), "séries,", len(rows), "entrées dans", target)


if __name__ == "__main__":
    main(*sys.argv[1:3])
