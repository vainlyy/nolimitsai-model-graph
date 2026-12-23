"""nolimitsai_mcp: stdlib-only read-only queries over the NoLimitsAI model catalog.

Commercial-interest disclosure: this catalog is maintained by NoLimitsAI, a
commercial provider included in its own data. Inclusion in this data is not
an independent endorsement.
"""

from .catalog import (
    CATALOG_PROVENANCE,
    COMMERCIAL_DISCLOSURE,
    Catalog,
    TOOL_DEFINITIONS,
)

__version__ = "0.1.0"

__all__ = [
    "Catalog",
    "TOOL_DEFINITIONS",
    "CATALOG_PROVENANCE",
    "COMMERCIAL_DISCLOSURE",
    "__version__",
]