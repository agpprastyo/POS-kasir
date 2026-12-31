export interface CustomerTargetingRule {
	targetCustomerIds?: string | null;
	targetCustomerGroupIds?: string | null;
}

/**
 * Parses a JSON array of IDs.
 * - Empty / null / undefined => `[]` (no restriction)
 * - Invalid JSON or non-array => `null` (fail closed)
 */
function parseIdList(raw?: string | null): string[] | null {
	if (!raw || raw.trim() === "") return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String) : null;
	} catch {
		return null;
	}
}

/**
 * Checks whether an order's customer matches the promotion customer or
 * customer-group targeting rules. Malformed rules fail closed (`false`).
 */
export function isCustomerEligible(
	rule: CustomerTargetingRule,
	customerId?: string | null,
	customerGroupId?: string | null,
): boolean {
	const allowedCustomers = parseIdList(rule.targetCustomerIds);
	const allowedGroups = parseIdList(rule.targetCustomerGroupIds);

	if (allowedCustomers === null || allowedGroups === null) {
		return false;
	}

	if (allowedCustomers.length === 0 && allowedGroups.length === 0) {
		return true;
	}
	if (customerId && allowedCustomers.includes(String(customerId))) {
		return true;
	}
	if (customerGroupId && allowedGroups.includes(String(customerGroupId))) {
		return true;
	}
	return false;
}
