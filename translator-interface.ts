import { TranslationRequest, TranslationResponse } from './translator';

/**
 * 通用翻译器接口
 * 定义所有翻译器必须实现的方法
 */
export interface ITranslator {
    /**
     * 翻译文本
     */
    translate(request: TranslationRequest): Promise<TranslationResponse>;

    /**
     * 检查翻译器是否已配置
     */
    isConfigured(): boolean;

    /**
     * 更新API密钥（兼容性方法）
     */
    updateApiKey?(apiKey: string): void;
}
