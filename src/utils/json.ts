import type { Attribute } from "../types/common.js";

/**
 * Pretty-print any value as indented JSON.
 * Handles bigint by converting to string representation.
 */
export function prettyJson(value: unknown): string {
	return JSON.stringify(
		value,
		(_key, v) => (typeof v === "bigint" ? v.toString() : v),
		2,
	);
}

/**
 * Resolve `{key}` template placeholders in a body string using attribute values.
 *
 * For example, given body = "User {user.id} logged in" and an attribute
 * with key "user.id" and value "abc123", returns "User abc123 logged in".
 *
 * Unresolved placeholders are left as-is.
 */
export function resolveBody(body: string, attributes: Attribute[]): string {
	if (!body.includes("{")) return body;

	const attrMap = new Map<string, string>();
	for (const attr of attributes) {
		attrMap.set(attr.key, String(attr.value));
	}

	return body.replace(/\{([^}]+)\}/g, (match, key: string) => {
		const value = attrMap.get(key);
		return value !== undefined ? value : match;
	});
}
