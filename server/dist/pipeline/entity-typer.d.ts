import { TypedEntity } from '../types';
/**
 * Classify an organization entity into a type
 * @param name - Entity name
 * @param context - Surrounding text context for inference
 * @returns Typed entity with classification and confidence
 */
export declare function typeEntity(name: string, context: string): TypedEntity;
/**
 * Classify multiple organizations at once
 */
export declare function typeEntities(names: string[], context: string): TypedEntity[];
/**
 * Filter typed entities by type
 */
export declare function filterByType(entities: TypedEntity[], types: string[]): TypedEntity[];
/**
 * Check if entities include any of the specified types
 */
export declare function hasEntityType(entities: TypedEntity[], types: string[]): boolean;
/**
 * Get all known entity lists for UI/documentation
 */
export declare function getKnownEntities(): {
    startups: string[];
    enterprises: string[];
    government: string[];
    media: string[];
    nonprofit: string[];
};
//# sourceMappingURL=entity-typer.d.ts.map