import { RawItem, SourceType, SourceAdapter } from '../types';
export declare abstract class BaseAdapter implements SourceAdapter {
    abstract readonly sourceType: SourceType;
    abstract readonly sourceId: string;
    abstract fetch(): Promise<RawItem[]>;
    isHealthy(): Promise<boolean>;
    protected createRawItem(data: Partial<RawItem>): RawItem;
}
//# sourceMappingURL=base.adapter.d.ts.map