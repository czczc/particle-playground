import json
import shutil
import subprocess
from pathlib import Path

import pytest

from playground import fmt


def test_number():
    assert fmt.number(30.007) == "30.007"
    assert fmt.number(2.34e24) == "2.34 × 10²⁴"
    assert fmt.number(8.18e-17) == "8.18 × 10⁻¹⁷"
    assert fmt.number(1e30) == "10³⁰"
    assert fmt.number(0) == "0"


def test_ensdf():
    assert fmt.ensdf("661.657", "3") == "661.657(3)"
    assert fmt.ensdf("0.5", "LT") == "< 0.5"
    assert fmt.ensdf("14.0", "GE") == "≥ 14.0"
    assert fmt.ensdf("1.2", "+5-3") == "1.2(+5−3)"
    assert fmt.ensdf("100", "SY") == "100 (from systematics)"
    assert fmt.ensdf("99.85") == "99.85"
    assert fmt.ensdf("1.248E+9", "3") == "1.248(3) × 10⁹"
    assert fmt.ensdf("2.0E-6", "4") == "2.0(4) × 10⁻⁶"
    assert fmt.ensdf_half_life("1.248E+9 Y", "3") == "1.248(3) × 10⁹ y"
    assert fmt.ensdf(None) == ""
    assert fmt.ensdf_half_life("30.08 Y", "9") == "30.08(9) y"
    assert fmt.ensdf_half_life("2.552 M", "1") == "2.552(1) min"
    assert fmt.ensdf_half_life("STABLE") == "stable"
    assert fmt.ensdf_half_life("5.57 EV", "25") == "5.57(25) eV"


def test_nudat():
    assert fmt.nds("1175.63 17") == "1175.63(17)"
    assert fmt.nds("100") == "100"
    assert fmt.nds("6.0E-4 7") == "6.0(7) × 10⁻⁴"
    assert fmt.nds("9.E-4 6") == "9.(6) × 10⁻⁴"
    assert fmt.with_uncertainty(30.007, '{"type": "asymmetric", "upperLimit": 0.023, "lowerLimit": 0.023}', "y") == "30.007 ± 0.023 y"
    assert fmt.with_uncertainty(8.154, '{"type": "symmetric", "value": 0.006}', "h") == "8.154 ± 0.006 h"
    assert fmt.with_uncertainty(1.5, '{"type": "asymmetric", "upperLimit": 0.2, "lowerLimit": 0.1}', "m") == "1.5 +0.2 −0.1 min"
    assert fmt.with_uncertainty(2.34e24, '{"type": "limit", "limitType": "lower", "isInclusive": false}', "y") == "> 2.34 × 10²⁴ y"
    assert fmt.with_uncertainty(5, '{"type": "approximation"}', "%") == "≈ 5 %"
    assert fmt.with_uncertainty(100, '{"type": "unreported"}', "%") == "100 %"
    assert fmt.with_uncertainty(4463230100, '{"type": "symmetric", "value": 5222253}', "y") == "(4.4632301 ± 0.0052223) × 10⁹ y"
    assert fmt.with_uncertainty(1248000000, '{"type": "symmetric", "value": 3000000}', "y") == "(1.248 ± 0.003) × 10⁹ y"
    assert fmt.with_uncertainty(7.7e24, '{"type": "asymmetric", "upperLimit": 4e23, "lowerLimit": 2e23}', "y") == "(7.7 +0.4 −0.2) × 10²⁴ y"
    assert fmt.with_uncertainty(100, '{"type": "symmetric", "value": 0}', "%") == "100 %"
    assert fmt.with_uncertainty(None, None) == ""


def test_pdg():
    assert fmt.pdg("493.677+-0.015", 0, 0, "MeV") == "493.677 ± 0.015 MeV"
    assert fmt.pdg("1.2380+-0.0020", -8, 0, "s") == "(1.2380 ± 0.0020) × 10⁻⁸ s"
    assert fmt.pdg("63.56+-0.11", -2, 1, "") == "(63.56 ± 0.11) %"
    assert fmt.pdg("(1637+-4)E-3", -12, 0, "s") == "(1637 ± 4) × 10⁻¹⁵ s"
    assert fmt.pdg("(-20+-280)E-3", -2, 1, "") == "(-20 ± 280) × 10⁻³ %"
    assert fmt.pdg("(90+110-120)E-3", -2, 0, "") == "(90+110-120) × 10⁻⁵"
    assert fmt.pdg("seen", 0, 0, "") == "seen"
    assert fmt.pdg_name("K+- --> mu+- nu_mu") == "K± → mu± nu_mu"
    assert fmt.pdg("<4.2E-11", 0, 0, "") == "<4.2 × 10⁻¹¹"
    assert fmt.pdg("<1.8", -25, 0, "e cm") == "<1.8 × 10⁻²⁵ e cm"
    assert fmt.pdg(">6.6E28", 0, 0, "yr") == ">6.6 × 10²⁸ yr"


def test_mode():
    assert [fmt.mode(m) for m in ("B-", "EC+B+", "a", "A", "IT", "B-n", "B-N", "ECp", "B-2N", "2B-", "f", "SF", "14C", "B-A", "EC")] == [
        "β⁻", "ε+β⁺", "α", "α", "IT", "β⁻n", "β⁻n", "εp", "β⁻2n", "2β⁻", "SF", "SF", "14C", "β⁻α", "ε"]


def test_endf_values_are_written_out_in_full():
    assert fmt.plus_minus(4.492, 0.02, "s") == "4.492 ± 0.02 s"
    assert fmt.plus_minus(0.0618832, 0.000309416) == "0.0618832 ± 0.000309416"
    assert fmt.plus_minus(0.000599988, 6.59986e-05) == "0.000599988 ± 0.0000659986"        # no exponent in the uncertainty
    assert fmt.plus_minus(949252600.0, 2840184.0, "s") == "(9.492526 ± 0.02840184) × 10⁸ s"
    assert fmt.plus_minus(2.7688e-05, 1.77203e-05) == "(2.7688 ± 1.77203) × 10⁻⁵"
    assert fmt.plus_minus(100.0, 0.0, "%") == "100 %"                                       # 0 is "not given"
    assert (fmt.plus_minus(0.0, 0.0), fmt.plus_minus(None), fmt.plus_minus(1e-06)) == ("0", "", "1 × 10⁻⁶")


def test_endf_decay_types_and_spins():
    assert [fmt.endf_mode(x) for x in (1.0, 1.1, 1.4, 1.5, 1.55, 1.5555, 2.0, 2.7, 2.77, 3.0, 4.0, 5.5, 6.0, 7.0)] == [
        "β⁻", "2β⁻", "β⁻α", "β⁻n", "β⁻2n", "β⁻4n", "ε+β⁺", "εp", "ε2p", "IT", "α", "2n", "SF", "p"]
    assert [fmt.spin_parity(*x) for x in ((3.5, 1), (0.0, -1), (2.0, None), (None, None))] == ["7/2+", "0-", "2", ""]


def test_a_half_life_in_seconds_in_the_unit_that_suits_it():
    assert fmt.in_units(949252600.0, 2840184.0) == "30.08 ± 0.09 y"              # 137Cs, a year of 365.25 days
    assert fmt.in_units(153.12, 0.06) == "2.552 ± 0.001 min"                      # 137mBa
    assert fmt.in_units(2.22102e16, 1.57788e13) == "(7.03799 ± 0.005) × 10⁸ y"
    assert fmt.in_units(0.0391, 0.0005) == "39.1 ± 0.5 ms"
    assert [fmt.in_units(4.492, 0.02), fmt.in_units(59.9), fmt.in_units(None)] == ["", "", ""]      # seconds suit it; stable


def test_pdg_names_are_typeset_as_pdg_history_does():
    from playground.data import PDG, connect
    if not PDG.exists() or not shutil.which("node"):
        pytest.skip("needs data/ and node")
    names = [r[0] for r in connect(PDG).execute("SELECT DISTINCT description FROM pdgid UNION SELECT DISTINCT name FROM pdgparticle") if r[0]]
    source = (Path(__file__).parent.parent / "apps/pdg-history/core.js").read_text()
    pretty = source[source.index("  var GREEK = {"):source.index("  /* comments and notes")]
    script = pretty + "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf8')).map(pretty)))"
    theirs = json.loads(subprocess.run(["node", "-e", script], input=json.dumps(names), capture_output=True, text=True, check=True).stdout)
    assert len(names) > 20000 and [fmt.pdg_html(n) for n in names] == theirs
    assert fmt.pdg_html("K+ → pi0 mu+ nu_mu") == "K<sup>+</sup> → π<sup>0</sup> μ<sup>+</sup> ν<sub>μ</sub>"
