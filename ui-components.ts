import { setIcon } from 'obsidian';

export interface TranslationBubbleOptions {
    translatedText: string;
    originalText: string;
    position: { x: number; y: number };
    onClose?: () => void;
    onCopy?: (text: string) => void;
}

export class TranslationBubble {
    private element: HTMLElement;
    private options: TranslationBubbleOptions;

    constructor(options: TranslationBubbleOptions) {
        this.options = options;
        this.element = this.createElement();
        this.setupEventListeners();
    }

    private createElement(): HTMLElement {
        const bubble = document.createElement('div');
        bubble.className = 'translation-bubble';
        
        // Header with close button
        const header = document.createElement('div');
        header.className = 'translation-bubble-header';
        
        const title = document.createElement('span');
        title.textContent = 'Translation';
        title.className = 'translation-bubble-title';
        
        const closeBtn = document.createElement('button');
        closeBtn.className = 'translation-bubble-close';
        setIcon(closeBtn, 'x');
        closeBtn.addEventListener('click', () => this.close());
        
        header.appendChild(title);
        header.appendChild(closeBtn);
        
        // Content area
        const content = document.createElement('div');
        content.className = 'translation-bubble-content';
        
        // Original text
        const originalSection = document.createElement('div');
        originalSection.className = 'translation-section original';
        
        const originalLabel = document.createElement('div');
        originalLabel.className = 'translation-label';
        originalLabel.textContent = 'Original:';
        
        const originalText = document.createElement('div');
        originalText.className = 'translation-text';
        originalText.textContent = this.options.originalText;
        
        originalSection.appendChild(originalLabel);
        originalSection.appendChild(originalText);
        
        // Translated text
        const translatedSection = document.createElement('div');
        translatedSection.className = 'translation-section translated';
        
        const translatedLabel = document.createElement('div');
        translatedLabel.className = 'translation-label';
        translatedLabel.textContent = 'Translation:';
        
        const translatedText = document.createElement('div');
        translatedText.className = 'translation-text';
        translatedText.textContent = this.options.translatedText;
        
        translatedSection.appendChild(translatedLabel);
        translatedSection.appendChild(translatedText);
        
        // Action buttons
        const actions = document.createElement('div');
        actions.className = 'translation-actions';
        
        const copyBtn = document.createElement('button');
        copyBtn.className = 'translation-action-btn copy-btn';
        copyBtn.textContent = 'Copy';
        setIcon(copyBtn, 'copy');
        copyBtn.addEventListener('click', () => this.copyTranslation());
        
        actions.appendChild(copyBtn);
        
        content.appendChild(originalSection);
        content.appendChild(translatedSection);
        content.appendChild(actions);
        
        bubble.appendChild(header);
        bubble.appendChild(content);
        
        return bubble;
    }

    private setupEventListeners(): void {
        // Close on escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.close();
            }
        });

        // Close on click outside
        document.addEventListener('click', (e) => {
            if (!this.element.contains(e.target as Node)) {
                this.close();
            }
        });
    }

    private copyTranslation(): void {
        navigator.clipboard.writeText(this.options.translatedText).then(() => {
            // Visual feedback for copy action
            const copyBtn = this.element.querySelector('.copy-btn') as HTMLElement;
            const originalText = copyBtn.textContent;
            copyBtn.textContent = 'Copied!';
            setTimeout(() => {
                copyBtn.textContent = originalText;
            }, 1000);
            
            if (this.options.onCopy) {
                this.options.onCopy(this.options.translatedText);
            }
        }).catch(() => {
            // Fallback for older browsers
            const textArea = document.createElement('textarea');
            textArea.value = this.options.translatedText;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
        });
    }

    show(): void {
        document.body.appendChild(this.element);
        
        // Position the bubble
        this.positionBubble();
        
        // Add show animation
        requestAnimationFrame(() => {
            this.element.classList.add('show');
        });
    }

    private positionBubble(): void {
        const { x, y } = this.options.position;
        const rect = this.element.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        
        let left = x;
        let top = y + 10; // Offset below cursor
        
        // Adjust if bubble would go off-screen
        if (left + rect.width > viewportWidth) {
            left = viewportWidth - rect.width - 10;
        }
        
        if (top + rect.height > viewportHeight) {
            top = y - rect.height - 10; // Position above cursor
        }
        
        this.element.style.left = `${Math.max(10, left)}px`;
        this.element.style.top = `${Math.max(10, top)}px`;
    }

    close(): void {
        if (this.element.parentNode) {
            this.element.classList.add('hide');
            setTimeout(() => {
                if (this.element.parentNode) {
                    this.element.parentNode.removeChild(this.element);
                }
            }, 200);
        }
        
        if (this.options.onClose) {
            this.options.onClose();
        }
    }
}

export class LoadingIndicator {
    private element: HTMLElement;
    private position: { x: number; y: number };

    constructor(position: { x: number; y: number }) {
        this.position = position;
        this.element = this.createElement();
    }

    private createElement(): HTMLElement {
        const indicator = document.createElement('div');
        indicator.className = 'translation-loading';
        
        const spinner = document.createElement('div');
        spinner.className = 'translation-spinner';
        
        const text = document.createElement('div');
        text.className = 'translation-loading-text';
        text.textContent = 'Translating...';
        
        indicator.appendChild(spinner);
        indicator.appendChild(text);
        
        return indicator;
    }

    show(): void {
        document.body.appendChild(this.element);
        
        // Position the indicator
        const { x, y } = this.position;
        this.element.style.left = `${x}px`;
        this.element.style.top = `${y + 10}px`;
        
        // Add show animation
        requestAnimationFrame(() => {
            this.element.classList.add('show');
        });
    }

    hide(): void {
        if (this.element.parentNode) {
            this.element.classList.add('hide');
            setTimeout(() => {
                if (this.element.parentNode) {
                    this.element.parentNode.removeChild(this.element);
                }
            }, 200);
        }
    }
}
