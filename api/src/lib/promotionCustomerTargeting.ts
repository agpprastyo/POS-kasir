export interface CustomerTargetingRule {
	targetCustomerIds?: string | null;
	targetCustomerGroupIds?: string | null;
}

function parseIdList(raw?: string | null): string[] {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
}

/**
 * Checks whether an order's customer matches the promotion/voucher customer
 * or customer-group targeting rules. Empty rules match all orders.
 */
export function isCustomerEligible(
	rule: CustomerTargetingRule,
	customerId?: string | null,
	customerGroupId?: string | null,
): boolean {
	const allowedCustomers = parseIdList(rule.targetCustomerIds);
	const allowedGroups = parseIdList(rule.targetCustomerGroupIds);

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
