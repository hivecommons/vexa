"""The outbound-URL guard vendored into signals (``meeting_signals.ssrf``): refusal of internal
destinations, IPv6 forms that carry an IPv4 address, and the operator allowance limits."""
import pytest

from meeting_signals import ssrf
from meeting_signals.ssrf import SSRFError, parse_allowance, validate_url


def _resolver(*ips):
    return lambda host: list(ips)


@pytest.mark.parametrize("addr", [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "::1", "::", "fe80::1", "fd00::1",
    "::ffff:127.0.0.1",          # IPv4-mapped
    "::127.0.0.1",               # IPv4-compatible
    "64:ff9b::7f00:1",           # NAT64 well-known prefix carrying 127.0.0.1
    "2002:7f00:0001::",          # 6to4 carrying 127.0.0.1
    "2130706433", "0x7f.1", "0177.0.0.1",   # numeric spellings of 127.0.0.1
    "not-an-address",            # unreadable is refused, not allowed
])
def test_internal_addresses_are_blocked(addr):
    assert ssrf.is_blocked_ip(addr)


@pytest.mark.parametrize("addr", ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"])
def test_public_addresses_are_not_blocked(addr):
    assert not ssrf.is_blocked_ip(addr)


def test_embedded_ipv4_is_empty_for_plain_v4_and_plain_v6():
    import ipaddress
    assert ssrf.embedded_ipv4(ipaddress.ip_address("8.8.8.8")) == []
    assert ssrf.embedded_ipv4(ipaddress.ip_address("2606:4700:4700::1111")) == []


@pytest.mark.parametrize("host", ["localhost", "LOCALHOST.", "app.localhost", "redis", "admin-api", ""])
def test_deployment_only_hostnames_are_blocked(host):
    assert ssrf.is_blocked_hostname(host)


def test_dotted_public_hostname_is_not_blocked():
    assert not ssrf.is_blocked_hostname("example.com")


@pytest.mark.parametrize("url,fragment", [
    ("ftp://example.com/x", "http or https"),
    ("file:///etc/passwd", "http or https"),
    ("http:///nohost", "valid hostname"),
    ("http://example.com:notaport/", "not a valid URL"),
])
def test_malformed_urls_are_refused(url, fragment):
    with pytest.raises(SSRFError, match=fragment):
        validate_url(url, _resolver("93.184.216.34"))


def test_one_private_answer_among_public_ones_refuses_the_url():
    with pytest.raises(SSRFError, match="internal or private"):
        validate_url("https://example.com/", _resolver("93.184.216.34", "10.0.0.5"))


def test_unresolvable_host_is_refused():
    with pytest.raises(SSRFError, match="could not be resolved"):
        validate_url("https://example.com/", _resolver())


def test_literal_internal_address_is_refused_without_a_lookup():
    def boom(host):
        raise AssertionError("must not resolve a literal")
    with pytest.raises(SSRFError):
        validate_url("http://[::ffff:127.0.0.1]/", boom)


def test_valid_url_returns_pinned_handle_not_a_string():
    pinned = validate_url("https://Example.com:8443/hook", _resolver("93.184.216.34"))
    assert pinned.host == "example.com"
    assert pinned.port == 8443
    assert pinned.scheme == "https"
    assert pinned.pinned_ips == ["93.184.216.34"]
    assert pinned != "https://Example.com:8443/hook"
    assert str(pinned) == "https://Example.com:8443/hook"


def test_resolve_false_checks_literals_and_names_but_never_resolves():
    def boom(host):
        raise AssertionError("must not resolve")
    assert validate_url("https://example.com/", boom, resolve=False).pinned_ips == []
    with pytest.raises(SSRFError):
        validate_url("http://127.0.0.1/", boom, resolve=False)
    with pytest.raises(SSRFError):
        validate_url("http://redis/", boom, resolve=False)


def test_webhook_wrapper_names_the_url_in_the_message():
    with pytest.raises(SSRFError, match="^Webhook URL"):
        ssrf.validate_webhook_url("http://10.0.0.1/", _resolver())


@pytest.mark.parametrize("addr", ["127.0.0.1", "169.254.169.254", "0.0.0.0", "224.0.0.1", "::1", "::ffff:127.0.0.1", "junk"])
def test_never_allowed_addresses(addr):
    assert ssrf.is_never_allowed_ip(addr)


def test_private_address_is_not_in_the_never_allowed_set():
    assert not ssrf.is_never_allowed_ip("10.1.2.3")


def test_allowance_admits_a_listed_internal_host_and_network():
    allow = parse_allowance("cal.corp, 10.20.0.0/16")
    pinned = validate_url("https://cal.corp/feed.ics", _resolver("10.20.1.1"), allow=allow)
    assert pinned.pinned_ips == ["10.20.1.1"]
    # the same URL without an allowance stays refused
    with pytest.raises(SSRFError):
        validate_url("https://cal.corp/feed.ics", _resolver("10.20.1.1"))


def test_allowance_never_admits_a_never_allowed_address():
    allow = parse_allowance("cal.corp, 10.20.0.0/16")
    with pytest.raises(SSRFError):
        validate_url("https://cal.corp/feed.ics", _resolver("169.254.169.254"), allow=allow)


@pytest.mark.parametrize("raw", ["127.0.0.0/8", "169.254.0.0/16", "localhost", "bad host!"])
def test_parse_allowance_refuses_entries_that_could_never_work(raw):
    with pytest.raises(ValueError):
        parse_allowance(raw)
