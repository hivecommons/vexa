import pytest

from meeting_signals.__main__ import boot_usd_per_mtok
from meeting_signals.config_preflight import ConfigError

KEY = "SIGNALS_USD_PER_MTOK"


def test_unset_or_empty_is_the_default_price():
    assert boot_usd_per_mtok({}) == 2.0
    assert boot_usd_per_mtok({KEY: ""}) == 2.0


def test_a_finite_positive_price_is_kept():
    assert boot_usd_per_mtok({KEY: "3.5"}) == 3.5


@pytest.mark.parametrize("raw", ["nan", "inf", "-1", "0", "abc"])
def test_a_price_that_leaves_the_cost_cap_meaningless_refuses_the_boot(raw):
    with pytest.raises(ConfigError, match=KEY):
        boot_usd_per_mtok({KEY: raw})
