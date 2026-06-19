document.addEventListener('DOMContentLoaded', () => {
    // App State
    let notes = [];
    let lastUpdated = null;
    let selectedNoteId = null;
    let activeFilter = 'all';
    let searchQuery = '';
    
    // Cache for DOM elements
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshSpinner = document.getElementById('refresh-spinner');
    const lastUpdatedTimeEl = document.getElementById('last-updated-time');
    
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search-btn');
    const filterTagsContainer = document.getElementById('filter-tags-container');
    
    const notesTimeline = document.getElementById('notes-timeline');
    const feedLoading = document.getElementById('feed-loading');
    const feedError = document.getElementById('feed-error');
    const feedEmpty = document.getElementById('feed-empty');
    const errorTextEl = document.getElementById('error-text');
    const retryBtn = document.getElementById('retry-btn');
    const resetFiltersBtn = document.getElementById('reset-filters-btn');
    const resultsCountEl = document.getElementById('results-count');
    
    // Tweet Composer Elements
    const tweetComposerCard = document.getElementById('tweet-composer-card');
    const composerActive = document.getElementById('composer-active');
    const composerEmptyState = document.getElementById('composer-empty-state');
    const previewDate = document.getElementById('preview-date');
    const previewBadge = document.getElementById('preview-badge');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const btnShorten = document.getElementById('btn-shorten');
    const btnCopy = document.getElementById('btn-copy');
    const btnTweet = document.getElementById('btn-tweet');
    
    // Mobile Drawer Elements
    const drawerOverlay = document.getElementById('drawer-overlay');
    const closeDrawerBtn = document.getElementById('close-drawer-btn');

    // Debounce timer for search
    let searchDebounceTimer;

    // Initialize application
    init();

    function init() {
        fetchReleaseNotes();
        setupEventListeners();
    }

    // Set up event listeners
    function setupEventListeners() {
        // Refresh feed
        refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
        retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
        
        // Reset filters
        resetFiltersBtn.addEventListener('click', resetFilters);

        // Search Input events
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value;
            toggleClearSearchButton();
            
            // Debounce filtering to keep UI snappy
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                renderTimeline();
            }, 200);
        });

        clearSearchBtn.addEventListener('click', () => {
            searchInput.value = '';
            searchQuery = '';
            toggleClearSearchButton();
            renderTimeline();
            searchInput.focus();
        });

        // Filter Tags events
        filterTagsContainer.addEventListener('click', (e) => {
            const tag = e.target.closest('.filter-tag');
            if (!tag) return;

            // Update active state in UI
            document.querySelectorAll('.filter-tag').forEach(el => el.classList.remove('active'));
            tag.classList.add('active');

            activeFilter = tag.dataset.type;
            renderTimeline();
        });

        // Textarea changes (update tweet preview & char count)
        tweetTextarea.addEventListener('input', updateTweetDetails);

        // Shorten Draft Button
        btnShorten.addEventListener('click', () => {
            if (!selectedNoteId) return;
            const currentText = tweetTextarea.value;
            const shortened = smartShorten(currentText);
            tweetTextarea.value = shortened;
            updateTweetDetails();
            
            // Visual feedback on button
            flashButton(btnShorten, '<i class="fa-solid fa-check"></i> Shortened');
        });

        // Copy Clipboard Button
        btnCopy.addEventListener('click', () => {
            const textToCopy = tweetTextarea.value;
            navigator.clipboard.writeText(textToCopy).then(() => {
                // Success visual feedback
                flashButton(btnCopy, '<i class="fa-solid fa-check"></i> Copied!');
            }).catch(err => {
                console.error('Failed to copy: ', err);
            });
        });

        // Close Mobile Drawer
        closeDrawerBtn.addEventListener('click', closeMobileDrawer);
        drawerOverlay.addEventListener('click', closeMobileDrawer);
    }

    // Fetch release notes from Backend API
    function fetchReleaseNotes(forceRefresh = false) {
        showLoadingState();
        
        let url = '/api/release-notes';
        if (forceRefresh) {
            url += '?refresh=true';
            refreshSpinner.classList.add('spinning');
            refreshBtn.disabled = true;
        }

        fetch(url)
            .then(response => {
                if (!response.ok) {
                    throw new Error(`Server returned HTTP ${response.status}`);
                }
                return response.json();
            })
            .then(data => {
                notes = data.notes || [];
                lastUpdated = data.last_updated;
                
                updateLastUpdatedHeader();
                renderTimeline();
                
                // Keep composer selected if still available, or hide it
                if (selectedNoteId) {
                    const noteExists = notes.some(n => n.id === selectedNoteId);
                    if (!noteExists) {
                        deselectNote();
                    }
                }
            })
            .catch(error => {
                console.error('Error fetching release notes:', error);
                showErrorState(error.message);
            })
            .finally(() => {
                refreshSpinner.classList.remove('spinning');
                refreshBtn.disabled = false;
            });
    }

    // Show loading state
    function showLoadingState() {
        feedLoading.style.display = 'flex';
        notesTimeline.style.display = 'none';
        feedError.style.display = 'none';
        feedEmpty.style.display = 'none';
    }

    // Show error state
    function showErrorState(message) {
        feedLoading.style.display = 'none';
        notesTimeline.style.display = 'none';
        feedError.style.display = 'flex';
        feedEmpty.style.display = 'none';
        errorTextEl.textContent = message || 'Check your internet connection and try again.';
    }

    // Update the last updated time in header
    function updateLastUpdatedHeader() {
        if (!lastUpdated) {
            lastUpdatedTimeEl.textContent = 'Never';
            return;
        }
        
        try {
            const date = new Date(lastUpdated);
            // Nicely formatted date & time
            lastUpdatedTimeEl.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' ' + date.toLocaleDateString();
        } catch (e) {
            lastUpdatedTimeEl.textContent = lastUpdated;
        }
    }

    // Reset all filter controls
    function resetFilters() {
        searchInput.value = '';
        searchQuery = '';
        toggleClearSearchButton();

        document.querySelectorAll('.filter-tag').forEach(el => el.classList.remove('active'));
        const allTag = document.querySelector('.filter-tag[data-type="all"]');
        if (allTag) allTag.classList.add('active');

        activeFilter = 'all';
        renderTimeline();
    }

    // Toggle Clear Search Button
    function toggleClearSearchButton() {
        if (searchQuery.length > 0) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
    }

    // Filter and Render Timeline Notes
    function renderTimeline() {
        // Filter logic
        const filteredNotes = notes.filter(note => {
            // Filter by Tag type
            if (activeFilter !== 'all' && note.type !== activeFilter) {
                return false;
            }
            
            // Filter by search query
            if (searchQuery.trim() !== '') {
                const query = searchQuery.toLowerCase().trim();
                const typeMatch = note.type.toLowerCase().includes(query);
                const dateMatch = note.date.toLowerCase().includes(query);
                const contentMatch = note.content_text.toLowerCase().includes(query);
                return typeMatch || dateMatch || contentMatch;
            }
            
            return true;
        });

        // Hide loading
        feedLoading.style.display = 'none';
        
        // Show count
        resultsCountEl.textContent = `${filteredNotes.length} item${filteredNotes.length === 1 ? '' : 's'}`;

        if (filteredNotes.length === 0) {
            notesTimeline.style.display = 'none';
            if (notes.length === 0) {
                showErrorState("No release notes found in feed.");
            } else {
                feedEmpty.style.display = 'flex';
            }
            return;
        }

        feedEmpty.style.display = 'none';
        feedError.style.display = 'none';
        notesTimeline.style.display = 'flex';

        // Build HTML
        notesTimeline.innerHTML = '';
        filteredNotes.forEach(note => {
            const isSelected = note.id === selectedNoteId;
            const card = document.createElement('div');
            card.className = `release-note-card ${isSelected ? 'selected' : ''}`;
            card.dataset.id = note.id;
            card.dataset.type = note.type;
            
            // Format semantic badge class
            const badgeClass = `badge-${note.type.toLowerCase().replace(/\s+/g, '-')}`;
            
            card.innerHTML = `
                <div class="card-indicator">
                    <div class="type-dot"></div>
                </div>
                <div class="card-main">
                    <div class="card-header">
                        <span class="card-date">${note.date}</span>
                        <span class="badge ${badgeClass}">${note.type}</span>
                    </div>
                    <div class="card-content">
                        ${note.content_html}
                    </div>
                    <div class="card-select-hint">
                        ${isSelected 
                            ? '<i class="fa-solid fa-circle-check"></i> Selected for X Draft' 
                            : '<i class="fa-solid fa-arrow-right-to-bracket"></i> Click to select & draft Tweet'
                        }
                    </div>
                </div>
            `;
            
            // Add click listener
            card.addEventListener('click', () => selectNote(note));
            
            notesTimeline.appendChild(card);
        });
    }

    // Select a note, populate composer
    function selectNote(note) {
        selectedNoteId = note.id;
        
        // Highlight active card
        document.querySelectorAll('.release-note-card').forEach(card => {
            if (card.dataset.id === note.id) {
                card.classList.add('selected');
                const hint = card.querySelector('.card-select-hint');
                if (hint) hint.innerHTML = '<i class="fa-solid fa-circle-check"></i> Selected for X Draft';
            } else {
                card.classList.remove('selected');
                const hint = card.querySelector('.card-select-hint');
                if (hint) hint.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> Click to select & draft Tweet';
            }
        });

        // Set up preview
        previewDate.textContent = note.date;
        previewBadge.textContent = note.type;
        
        // Reset badge colors on preview card
        previewBadge.className = 'badge'; // Reset classes
        const badgeClass = `badge-${note.type.toLowerCase().replace(/\s+/g, '-')}`;
        previewBadge.classList.add(badgeClass);

        // Prepopulate text
        tweetTextarea.value = generateInitialDraft(note);
        
        // Toggle view
        composerEmptyState.style.display = 'none';
        composerActive.style.display = 'flex';
        
        updateTweetDetails();

        // Mobile drawer handling
        if (window.innerWidth <= 1024) {
            tweetComposerCard.classList.add('drawer-open');
            drawerOverlay.classList.add('active');
        }
    }

    // Deselect a note and clear composer
    function deselectNote() {
        selectedNoteId = null;
        composerActive.style.display = 'none';
        composerEmptyState.style.display = 'flex';
        
        document.querySelectorAll('.release-note-card').forEach(card => {
            card.classList.remove('selected');
        });
        
        closeMobileDrawer();
    }

    // Generate formatted text for tweet draft
    function generateInitialDraft(note) {
        // E.g.,
        // 📢 BigQuery Release Update (June 17, 2026):
        // 🔹 Feature: You can now enable autonomous embedding generation on table columns...
        // 
        // 🔗 https://docs.cloud.google.com/bigquery/docs/release-notes#June_17_2026
        
        const emojiMap = {
            'Feature': '✨',
            'Announcement': '📢',
            'Issue': '⚠️',
            'Change': '⚙️',
            'Deprecation': '🛑',
            'Update': '🔹'
        };
        const emoji = emojiMap[note.type] || '🔹';
        
        const header = `📢 BigQuery Update (${note.date}):\n${emoji} ${note.type}: `;
        const footer = `\n\n🔗 Details: ${note.link}`;
        
        const text = note.content_text;
        const limit = 280;
        
        const overhead = header.length + footer.length;
        const maxTextLen = limit - overhead;
        
        if (text.length <= maxTextLen) {
            return `${header}${text}${footer}`;
        } else {
            // Cut text safely
            const truncated = text.substring(0, maxTextLen - 3) + '...';
            return `${header}${truncated}${footer}`;
        }
    }

    // Helper to smart shorten the text while keeping URLs untouched
    function smartShorten(text) {
        if (text.length <= 280) return text;
        
        // Find URLs
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        const urls = text.match(urlRegex);
        
        if (urls && urls.length > 0) {
            // Take the last URL as it is likely our main documentation link
            const linkUrl = urls[urls.length - 1];
            
            // Split by this URL to get the core message
            const parts = text.split(linkUrl);
            const mainContent = parts[0].trim();
            const afterLink = parts[1] || '';
            
            // Reconstruct the suffix
            const suffix = `\n\n${linkUrl}${afterLink}`;
            const maxContentLen = 280 - suffix.length;
            
            if (mainContent.length > maxContentLen) {
                // Truncate the main content part
                const truncated = mainContent.substring(0, maxContentLen - 3).trim() + '...';
                return truncated + suffix;
            } else {
                return mainContent + suffix;
            }
        } else {
            // Standard truncation if no URLs are present
            return text.substring(0, 277) + '...';
        }
    }

    // Update character count and Tweet Link
    function updateTweetDetails() {
        const text = tweetTextarea.value;
        const len = text.length;
        
        charCounter.textContent = `${len} / 280`;
        
        // Visual indicator for limits
        charCounter.classList.remove('warning', 'exceeded');
        if (len > 280) {
            charCounter.classList.add('exceeded');
        } else if (len > 250) {
            charCounter.classList.add('warning');
        }

        // Set Tweet URL (Web Intent)
        btnTweet.href = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
        
        // Make it look disabled if it exceeds X length (though intent will still load, but nice feedback)
        if (len > 280) {
            btnTweet.classList.add('disabled-btn');
        } else {
            btnTweet.classList.remove('disabled-btn');
        }
    }

    // Close Mobile Drawer
    function closeMobileDrawer() {
        tweetComposerCard.classList.remove('drawer-open');
        drawerOverlay.classList.remove('active');
    }

    // Visual button feedback flash helper
    function flashButton(btn, successHtml) {
        const originalHtml = btn.innerHTML;
        btn.innerHTML = successHtml;
        btn.classList.add('btn-success-flash');
        
        setTimeout(() => {
            btn.innerHTML = originalHtml;
            btn.classList.remove('btn-success-flash');
        }, 1500);
    }
});
