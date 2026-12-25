<template>
  <!-- Whatever moves on this screen follows the reader's motion setting. -->
  <MotionConfig reduced-motion="user">
  <!-- The top bar and the input bar lie over the conversation, which runs to the panel's top and
       foot underneath them (docs/web.md, 「The top bar and the input bar lie over the conversation」).
       What each takes is measured and handed to the conversation as room at its top and foot and as
       the scroll padding a held row and the end are kept clear of. -->
  <UDashboardPanel
    id="room"
    :ui="{
      body: `p-0 sm:p-0 pt-(--room-head) pb-[calc(var(--room-foot)+var(--room-typing)+var(--bmo-foot-lift,0px))] sm:pt-(--room-head) sm:pb-[calc(var(--room-foot)+var(--room-typing)+var(--bmo-foot-lift,0px))] ${barGrown ? 'scroll-pt-[calc(var(--room-head)+var(--room-choose))]' : 'scroll-pt-(--room-head)'} scroll-pb-[calc(var(--room-foot)+var(--room-typing)+var(--bmo-foot-lift,0px))] overscroll-none ${STABLE_GUTTER} ${TRACK_BETWEEN_BARS}`
    }"
    :style="{ '--room-head': `${headHeight}px`, '--room-choose': `${chooseHeight}px`, '--room-foot': `${footHeight}px`, '--room-typing': `${typingBand}px`, '--feed-gutter': `${feedGutter}px` }"
    @dragover.prevent="dragging = true"
    @dragleave="dragging = false"
    @drop.prevent="onDrop"
  >
    <template #header>
      <!-- The bars run to the panel's edges, so their lines meet the line beside the panel, and the
           scrollbar runs between them rather than under them. The top bar is every page's top bar —
           its height, padding, title and mark size — on the translucent ground only this room's
           bars wear. The ground and the edge are the whole bar's, so the choosing row unfolding
           under the navbar grows the bar itself; and the ground fades out a short way under the
           edge, so words passing under the bar read as going under it rather than cut.
           The bar grows by moving, never by changing size: the row stands laid out under the navbar
           all along, and the ground, its edge and its fade slide down over it from where they rest at
           the navbar's foot, by the row's own height, inside the bar's clip, which hides what stands
           above the panel and keeps the fade's room under the bar. Only a transform moves, so the
           growing is the compositor's, and of the conversation under it only the day marks stepping
           down with it are laid out again. Where the bar does not stand, nothing of it takes a
           press. -->
      <div
        ref="roomHead"
        class="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col overflow-clip pb-3"
      >
        <div ref="roomNavbar" class="pointer-events-auto relative z-10">
          <!-- The name's own box clips nothing of the button it stands as, whose hover reaches a little past its words;
               the button itself cuts the name short. -->
          <ConsoleTitleBar
            :title="title"
            :toggle="!embedded"
            :ui="{ root: 'border-b-0', title: 'min-w-0 overflow-visible!' }"
          >
            <!-- The room's picture opens whole when pressed, as a face beside a bubble does; a room
                 standing as its letter has nothing to open. It stands where every other page's mark
                 stands, at that mark's size: picture and dot together are the room's mark, not the bar's icon
                 buttons, and the marker on the cluster is what the bar's square measurement holds apart
                 (docs/web.md, 「The title bar」). The dot is the room's people's presence, a button of its
                 own on every room: its tooltip says it in words, and it opens the room's people, each with their own
                 (docs/web.md, 「Presence and typing」). Its press reaches a little past the dot, so a finger finds it. -->
            <template #leading>
              <!-- An embedded room asked for a way back hands the press to the window framing it (docs/web.md,
                   「A room embedded」). -->
              <UTooltip v-if="backAsked" :text="$t('common.action.back')">
                <UButton icon="i-material-symbols-arrow-back" color="neutral" variant="ghost" :aria-label="$t('common.action.back')" @click="handBack" />
              </UTooltip>
              <span class="relative me-2 flex shrink-0">
                <!-- The room's picture, and the press that opens it whole, stand in the one profile-photo component. -->
                <ProfilePhoto :face="roomAvatar" :name="title" size="2xs" />
                <UTooltip v-if="presenceHere.best !== null" :text="presenceLine ?? undefined" :disabled="presenceLine === null">
                  <button
                    type="button"
                    class="absolute -end-0.5 -bottom-0.5 size-2 rounded-full ring ring-bg transition-colors before:absolute before:-inset-2 before:content-['']"
                    :class="presenceDot"
                    :aria-label="$t('room.aria.presence_open', { state: presenceLine ?? '' })"
                    @click="openInfo('members')"
                  />
                </UTooltip>
              </span>
              <RoomPictureViewer ref="pictureViewer" :chat-id="chatId" @show="showInMessage" />
            </template>

            <!-- The room's name is a button of its own, which opens the room information (docs/web.md, the room
                 screen's room information); it is cut short where the bar is short, as the name always is. -->
            <template #title>
              <UTooltip :text="$t('room_info.title.sheet')">
                <button
                  type="button"
                  class="-mx-1 min-w-0 truncate rounded-md px-1 text-start transition-colors hover:bg-elevated active:bg-accented"
                  @click="openInfo(infoTab)"
                >
                  {{ title }}
                </button>
              </UTooltip>
            </template>

            <!-- What acts on this room alone stands beside its name: its menu, what waits, the pinned button
                 and the window's time left last; the right end keeps what every screen carries. The menu
                 button's own box stands 8px from the name's end, the gap every heading row keeps between its
                 title and its button: the bar's own 4px and 4px more. On a short bar, by the bar's own width, the
                 pinned button folds into the menu and the time left to its mark, and on a narrow screen what waits
                 folds into the menu too, so the menu and the time left stand beside the name (docs/web.md, 「The
                 title bar」). -->
            <template #trailing>
              <UDropdownMenu :items="menuItems" :content="roomMenuContent">
                <UTooltip :text="$t('common.action.more')">
                  <UButton icon="i-material-symbols-more-vert" color="neutral" variant="ghost" class="ms-1" :aria-label="$t('common.action.more')" data-room-menu />
                </UTooltip>
              </UDropdownMenu>
              <!-- What is under way for this room, for the administrator and whoever governs the room (docs/web.md,
                   the room screen's list of what is under way). -->
              <RoomBackground v-if="administrator || governs" v-model:open="backgroundOpen" v-model:count="backgroundCount" :chat-id="chatId" />
              <!-- The room's pinned messages, one press a message, newest first (docs/web.md, 「What was done to a
                   message」). Only the window's time left stands after it, so the message it names changing moves no
                   button. -->
              <UTooltip v-if="pinnedShown !== null" :text="pinnedTip">
                <UButton
                  icon="i-material-symbols-keep"
                  color="neutral"
                  variant="ghost"
                  class="hidden min-w-0 @3xl/title-bar:inline-flex"
                  :aria-label="$t('room.aria.pinned_open', { n: countText(pins.length) })"
                  @click="stepPinned"
                >
                  <span class="max-w-48 truncate text-sm">{{ pinnedLine }}</span>
                </UButton>
              </UTooltip>
              <!-- How long the chat agent's window here has left, for as long as it is open
                   (docs/web.md, 「The window's time left stands in the top bar」). -->
              <RoomWindowClock v-if="listeningWindow !== null" :closes-at="listeningWindow.closesAt" />
              <RoomInfoSheet
                v-model:open="infoOpen"
                v-model:tab="infoTab"
                v-model:let-in="letInOpen"
                :chat-id="chatId"
                :title="title"
                :avatar="roomAvatar"
                :avatars="avatars"
                :administrator="administrator"
                :manages="manages"
                :removable="removable"
                :picture-settable="governs && roomAgent === null"
                :federated="shownRoom?.federated === true"
                @left="void roomLeft()"
                @remove="removalOpen = true"
                @show="showInMessage"
              />
              <RoomOverlay v-if="overlayStands" v-model:open="overlayOpen" :chat-id="chatId" :title="title" />
              <RoomRemovalDialog v-if="administrator" v-model:open="removalOpen" :chat-id="chatId" :title="title" />
              <AgentSessionDialog v-model:open="sessionOpen" :ask="sessionAsk" />
              <RoomLiveStage
                v-model:open="liveFull"
                :state="liveState"
                :taps="liveTaps"
                :captions="liveCaptions"
                :person="livePerson"
                :agent="liveAgentName"
                :lines="liveLines"
                :times="liveTimes"
                :speaker="liveSpeaker"
                @speaker="toggleLiveSpeaker"
                @stop="stopTalk"
                @jump="jumpFromTalk"
              />
            </template>
          </ConsoleTitleBar>
        </div>

        <!-- While messages are being picked the bar grows downward and the choosing row unfolds in
             it (docs/web.md, 「The top bar and the input bar lie over the conversation」): the bar lies
             over the conversation, which keeps only the resting
             bar's room, so no message moves as it grows or folds. The row stands in the same column
             the feed reads in, its checkbox hanging outside it by what a row's own mark hangs out by,
             so the select-all checkbox and the marks down the rows stand on one vertical line, and
             everything in it stands on one centre line. The bar grows as the rows' choosing column
             opens and folds as it closes, one movement on the one choosing motion, so neither is
             seen waiting for the other (docs/web.md, 「Motion」). -->
        <div ref="chooseRow" class="relative">
          <!-- The bar's ground, edge and fade, reaching up behind the navbar to the bar's top. The
               box moving it is the row's own height, so it rests folded at the navbar's foot by that
               height from the first frame drawn, measured by nothing. -->
          <div
            :class="[
              'absolute inset-0 transition-[translate]',
              choosingMotion,
              barGrown ? '' : '-translate-y-full'
            ]"
          >
            <div class="absolute inset-x-0 bottom-0 top-[calc(max(var(--room-head),var(--ui-header-height))*-1)] border-b border-default bg-default/75 backdrop-blur-md after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--ui-bg)_75%,transparent),transparent)]" />
          </div>

          <div class="relative overflow-clip">
            <div
              :class="[
                'pe-(--feed-gutter) transition-[translate,visibility]',
                choosingMotion,
                barGrown ? 'pointer-events-auto' : 'invisible -translate-y-full'
              ]"
            >
              <!-- The find row stands where the choosing row does, the bar growing by it the same way (docs/web.md,
                   the room screen's find). -->
              <UContainer v-if="finding" class="flex min-w-0 items-center gap-2 py-2">
                <UInput
                  ref="findBox"
                  v-model="findQuery"
                  icon="i-material-symbols-search"
                  size="sm"
                  class="min-w-0 flex-1"
                  :placeholder="$t('room.label.find_box')"
                  :aria-label="$t('room.label.find_box')"
                  @keydown.enter.exact.prevent="stepFound(-1)"
                  @keydown.enter.shift.prevent="stepFound(1)"
                  @keydown.esc.prevent="closeFind"
                >
                  <template v-if="findCount !== ''" #trailing>
                    <span class="text-sm text-muted tabular-nums">{{ findCount }}</span>
                  </template>
                </UInput>
                <UTooltip :text="$t('room.action.find_previous')">
                  <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-keyboard-arrow-up" :aria-label="$t('room.action.find_previous')" :disabled="foundAt === null || foundAt === 0" @click="stepFound(-1)" />
                </UTooltip>
                <UTooltip :text="$t('room.action.find_next')">
                  <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-keyboard-arrow-down" :aria-label="$t('room.action.find_next')" :disabled="foundAt === null || foundAt === found.length - 1" @click="stepFound(1)" />
                </UTooltip>
                <UTooltip :text="$t('common.action.close')">
                  <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-close" :aria-label="$t('common.action.close')" @click="closeFind" />
                </UTooltip>
              </UContainer>
              <UContainer v-else class="flex min-w-0 items-center gap-2 py-2">
                <!-- The count follows the choose-all control straight on: the control already keeps
                     room past its words, which is all the step the two need. -->
                <span class="flex min-w-0 items-center">
                  <ChooseAll :class="CHOOSE_GUTTER" :keys="itemKeys" :selected="selected" @choose="chooseAll" />
                  <RollingSentence class="min-w-0 truncate text-sm text-muted" :keypath="'room.status.selected_count'" :figures="{ n: selected.size }" />
                </span>
                <span class="ms-auto flex shrink-0 items-center gap-2">
                  <UButton size="sm" icon="i-material-symbols-content-copy-outline" :label="$t('common.action.copy')" :disabled="selected.size === 0" @click="copySelected" />
                  <UButton size="sm" color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="stopSelecting" />
                </span>
              </UContainer>
            </div>
          </div>
        </div>
      </div>
    </template>

    <template #body>
      <!-- The conversation is a layer of its own, and a message flying to its place flies in it: over
           the rows, under the bars and everything else laid over the conversation (docs/web.md,
           「What arrives comes in at the end」). -->
      <UContainer ref="feed" data-flight-layer :data-tails-still="tailsStill || undefined" class="relative isolate flex-1 flex flex-col gap-4 sm:gap-6 py-4 sm:py-6">
        <!-- Messages chosen one after another stand on one band painted across the conversation's
             whole width, from the panel's edge to the scrollbar, its ground running across the room
             between them, with no room added round a bubble. The bands lie behind the rows and are
             measured off them, so a run joining or parting moves nothing. -->
        <div
          v-for="box in choiceBoxes"
          :key="box.key"
          aria-hidden="true"
          class="pointer-events-none absolute -z-10 bg-primary/10"
          :style="{ top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px` }"
        />
        <UAlert v-if="roomFeed.failure.value" color="error" variant="subtle" :description="roomFeed.failure.value" />

        <ContentSkeleton v-if="roomFeed.loadingOlder.value" listClass="flex flex-col gap-(--chat-message-gap)" :label="$t('room.status.earlier_loading')">
          <RoomMessageSkeleton />
        </ContentSkeleton>
        <!-- Where the room's line begins: the conversation's start, or how far back the chat services its past
             comes over from have handed it over (docs/web.md, 「Where a room's line begins」). The line keeps its
             height while that is asked, so nothing under it moves when it is said. -->
        <p v-else-if="lineBegins" class="min-h-5 text-center text-sm text-dimmed">
          {{ lineBeginsText }}
        </p>

        <ContentSkeleton
          v-if="(roomFeed.loading.value || !opened) && roomFeed.messages.value.length === 0"
          :rows="5"
          listClass="flex flex-col gap-(--chat-message-gap)"
          :label="$t('room.status.talk_loading')"
        >
          <RoomMessageSkeleton />
        </ContentSkeleton>
        <EmptyState v-else-if="days.length === 0 && !roomFeed.failure.value" :text="$t('room.status.no_messages')" />

        <!-- The way down floats over the conversation above the input (below, outside the
             scroll); the list's own way down is not used. -->
        <UChatMessages
          :should-scroll-to-bottom="false"
          :auto-scroll="false"
          :class="{ invisible: !opened && !keptStood }"
          :ui="{ root: 'px-0 gap-0' }"
        >
          <!-- Each day, as its senders' runs. -->
          <template v-for="entry in dayRuns" :key="entry.key">
            <!-- The date mark holds to the top under the top bar: the conversation's own top padding
                 is the bar's room, which what holds to the top already keeps clear of, and it steps
                 down with the bar's foot, on the bar's motion, while choosing grows the bar. The mark keeps the
                 same room above and below it, so it stands centred between the bubbles on either side, a run's
                 own room round its rows counted in (docs/web.md, 「The conversation's measures」). -->
            <div
              :class="[
                'sticky z-10 my-7 self-center transition-[top]',
                choosingMotion,
                barGrown ? 'top-[calc(var(--spacing)*3+var(--room-choose))]' : 'top-3'
              ]"
            >
              <RoomDayPicker :label="entry.day.label" :day="entry.day.key" @pick="jumpToDay" />
            </div>

            <RoomSenderRun
              v-for="run in entry.runs"
              :key="run.key"
              :side="run.side"
              :sender-name="run.senderName"
              :avatar="run.notice ? undefined : run.avatar"
              :selecting="selecting"
            >
              <RoomMessage
                v-for="(item, at) in run.rows"
                :key="item.life ?? item.key"
                :item="item"
                :day="entry.day.key"
                :place="runPlace(at === 0, at === run.rows.length - 1)"
                :arriving="arrivals.has(item.key)"
                :chat-id="chatId"
                :selecting="selecting"
                :selected="selected.has(item.key)"
                :quoting="quotingKey === item.key"
                :flashed="flashKey === item.key"
                :roving="item.key === rovingKey"
                :administrator="manages"
                :governs="governs"
                :writable="writable"
                :chip="voiceRow === item.key ? voiceState : null"
                :talking="liveOn"
                :speaks="sessionActs?.live === true"
                @voice="toggleVoice"
                @select="startAt"
                @pick="pick"
                @reply="startReply"
                @quote="startQuote"
                @unquote="stopQuote"
                @copy="copyOne"
                @copy-body="copyBody"
                @copy-ref="copyRef"
                @jump="jumpTo"
                @focused="focusedKey = $event"
                @move="moveFocus"
                @retry="retry"
                @discard="discard"
                @forward="forwardMessageOf"
                @react="reactToMessage"
                @pin="pinMessageAsReader"
                @resend="resendMessageAsReader"
                @edit="editMessageOf"
                @remove="removeMessage"
              />
            </RoomSenderRun>
          </template>

          <!-- The thinking line stands at the conversation's foot, under the day's rows and above the passing word.
               It is no message row (docs/web.md, 「Room screen」). The list stands whether a loop runs
               or not, so the line unfolds where it lands and folds away where it stood without the screen jumping;
               supervisors joining or leaving change the one line it holds. -->
          <MovingList tag="div" filling="unfolds" class="flex flex-col">
            <div v-if="thinkingAgents.length > 0" key="thinking">
              <RoomReasoning v-model:open="thinkingOpen" :agents="thinkingAgents" :selecting="selecting" />
            </div>
          </MovingList>

          <ContentSkeleton v-if="roomFeed.loadingNewer.value" listClass="flex flex-col gap-(--chat-message-gap)" :label="$t('room.status.later_loading')">
          <RoomMessageSkeleton />
          </ContentSkeleton>

          <!-- A passing word about the round stands at the conversation's foot. The word is no
               message, so it keeps room of its own from the conversation above it. -->
          <MovingList v-if="outcome !== null" tag="div" filling="unfolds" :class="['mt-4 flex flex-col items-center self-center text-center text-sm text-muted', wordsWrap]">
            <p key="said">{{ outcomeLine(t, outcome) }}</p>
          </MovingList>
        </UChatMessages>

        <!-- Where a flight is put: the layer's last child, of no box of its own, so a flight coming
             and going leaves every row where it stood among its siblings. -->
        <div data-flight-host class="contents" />
      </UContainer>
    </template>

    <template #footer>
      <!-- The way to the end stands a small step above the input bar's top edge, its trailing edge on
           the send button's, and moves with that edge as the bar grows (docs/web.md, 「The way
           down」). It stands only while the reader stands away from the end and is not scrolling up:
           it slides up from under the bar's edge once they scroll down short of the end, and slides
           back down as they reach it, or as they scroll up again. A glide that carries the reader
           down to what arrived is not the reader standing back. It counts what arrived at the end
           while the reader stood away. The way down goes to the room's end, which a feed standing
           back in the room reads first rather than paging down to it. -->
      <div
        class="pointer-events-none absolute z-10 flex overflow-hidden px-(--chat-face-gap) pt-(--chat-face-gap) pb-(--chat-face-gap)"
        :style="{ bottom: 'calc(var(--room-foot) + var(--bmo-foot-lift, 0px))', insetInlineEnd: `calc(${feedGutter + wayDownEnd}px - var(--chat-face-gap))` }"
      >
        <Transition
          enter-active-class="transition-transform duration-(--bmo-motion-pop) ease-(--bmo-ease-enter) motion-reduce:transition-none"
          leave-active-class="transition-transform duration-(--bmo-motion-pop) ease-(--bmo-ease-exit) motion-reduce:transition-none"
          enter-from-class="translate-y-[calc(100%+var(--chat-face-gap))]"
          leave-to-class="translate-y-[calc(100%+var(--chat-face-gap))]"
        >
          <UChip v-if="wayDownShown" :show="unseen > 0" size="3xl" color="primary" class="pointer-events-auto">
            <template #content><RollingNumber :value="unseen" /></template>
            <UTooltip :text="$t('room.action.to_latest')">
              <UButton
                icon="i-material-symbols-arrow-downward"
                color="neutral"
                variant="outline"
                class="shadow-sm"
                :aria-label="$t('room.action.to_latest')"
                @click="scrollToBottom"
              />
            </UTooltip>
          </UChip>
        </Transition>
      </div>

      <!-- Who else is writing here, and the agents answering a round, floating in a band of its own over the input bar,
           or at the conversation's foot for a reader with no box (docs/web.md, 「Presence and typing」, the room's
           typing picture). -->
      <RoomTypingPicture
        :chat-id="chatId"
        :agents="agentTypists"
        class="absolute inset-x-0 z-20 h-(--room-typing) pe-(--feed-gutter)"
        :style="{ bottom: 'calc(var(--room-foot) + var(--bmo-foot-lift, 0px))' }"
        @standing="typingStanding = $event"
      />
      <!-- The foot of the room is a column that can be squeezed, and what gives way in it is the
           question stack rather than the box they type in: the foot takes whatever the conversation
           above it does not need, and on a phone with the keyboard up that can be less than the
           cards would like. It is a bar along the panel's foot, its full width with its edge over it,
           on the translucent ground the room's top bar wears, and the conversation runs on under it. It
           stands at the foot of the shell, which stands by what is visible, so a keyboard re-places it
           with the shell; while nothing overlays the window it keeps the phone's gesture bar's height
           under its padding, so its box stands above that bar and its ground runs under it (docs/web.md,
           「What floats over the screen keeps clear of the bars a phone lays over it」). -->
      <div
        v-if="writable"
        ref="composerFoot"
        data-screen-foot
        class="absolute inset-x-0 bottom-[var(--bmo-foot-lift,0px)] z-20 flex max-h-[calc(100%-var(--room-head))] min-h-0 flex-col border-t border-default pt-(--chat-bar-pad) pe-(--feed-gutter) backdrop-blur-md"
        :class="[dragging ? 'bg-elevated/75' : 'bg-default/75', overlaid ? 'pb-(--chat-bar-pad)' : 'pb-[calc(var(--chat-bar-pad)+var(--bmo-safe-bottom))]']"
      >
        <UContainer class="flex min-h-0 flex-col">
          <!-- The words they type run the box's whole width and keep each line written while they
               writes (docs/web.md, 「The top bar and the input bar lie over the conversation」). -->
          <ChatComposer
            ref="composer"
            kind="room"
            :draft-id="chatId"
            split
            inline
            :attachable="true"
            :disabled="leaving"
            :attach-limits="attachLimits"
            :label="$t('room.label.messages')"
            :placeholder="composerPlaceholder"
            :mention="mentionSources"
            :secrets="signedUser !== null"
            :adds="passageQuotes.length > 0"
            @escape="onEscape"
            @submit="send"
            @typing="typingTeller.typed"
          >
            <template #tools>
              <RoomLiveTalk v-if="sessionActs?.live" :on="liveState !== 'off'" :opening="liveOpening" :disabled="leaving" @toggle="toggleLive" />
            </template>

            <!-- What the next message answers or quotes: the whole message a reply answers and the passages chosen
                 from any, one chip each, until they are sent or dropped. -->
            <template v-if="replyTarget !== null || passageQuotes.length > 0 || (liveOn && !liveFull)" #lead>
              <RoomLiveStatus v-if="liveOn && !liveFull" :state="liveState" :captions="liveCaptions" @enlarge="liveFull = true" @stop="stopTalk" />
              <RoomQuoteChips v-if="replyTarget !== null || passageQuotes.length > 0" v-model:quotes="passageQuotes" :reply="replyTarget" @jump="jumpTo" @cancel-reply="cancelReply" />
            </template>
          </ChatComposer>
        </UContainer>
      </div>
    </template>
  </UDashboardPanel>
  </MotionConfig>

  <!-- What a job stopped to ask the owner, in a window over his own chat rather than in the foot of it, so neither the
       conversation nor the box he writes in gives up height to it (docs/web.md, 「The questions window」). It is his own
       chat that a question is put to, so it stands here and only here: the queue beside this room is where the work is
       read. It first stands within the conversation, under the top bar and over the input bar, for the owner's login alone,
       who alone answers it: another administrator reading his chat sees no window. It is stood up once the input bar is
       drawn, since its first place is read from the conversation's top bar and input bar, and placed before them it
       would stand against the whole screen, over the question bar. -->
  <QuestionWindow v-if="questionsHere && writable" :area="questionArea" :foot="footHeight" />

  <!-- A message the reader's own edited: its words in a box, saved to the record (docs/web.md, the room screen's
       message menu). -->
  <!-- Words chosen in a bubble quoted with words of the reader's own, and the marks every quoted passage leaves
       (docs/web.md, the room screen's section on quoting passages). -->
  <RoomQuoting v-if="writable" v-model:quotes="passageQuotes" :root="feedRef?.$el" :items="items" @send="sendQuote" @rewrite="rewriteQuote" @close="stopQuote" />

  <RoomMessageEditDialog v-model:open="editingOpen" :text="editing?.text ?? ''" :description="editing?.senderName ?? ''" :save="saveEdit" />

  <!-- A message the owner forwards into another room: the rooms it can go into, a search over their names, and the
       record's answer opening the copy (docs/web.md, the room screen's message menu). -->
  <RoomForwardDialog v-model:open="forwardingOpen" :rooms="forwardingRooms" :description="forwardingDescription" :forward="saveForward" />


</template>

<script setup lang="ts">
import { MotionConfig } from "motion-v";

import { countText } from "~/domain/numbers";
import { roomMayWrite, useAdministrator, useSignedUser } from "~/domain/access";
import { keepDialogFocus } from "~/domain/menu-focus";
import { roomSessionItems } from "~/domain/agent-session";
import { useRoomClear } from "~/domain/room-clear";
import { useRoomReaderActs } from "~/domain/room-reader-acts";
import { useRoomFollowMove } from "~/domain/room-follow-move";
import { useRoomSending } from "~/domain/room-sending";
import { useRoomScroll } from "~/domain/room-scroll";
import { useRoomQuoting } from "~/domain/room-quoting";
import { useRoomChoosing } from "~/domain/room-choosing";
import { useRoomFindBar } from "~/domain/room-find-bar";
import { useSectionAccess, useSectionAccessReady } from "~/domain/section-access";
import { useInitialRead } from "bmo-ui/app/domain/loading";
import { lineName, soundName, spokenName } from "~/domain/live-stage";
import { useLiveTalk } from "~/domain/live-talk-room";
import { voiceFailureText } from "~/domain/live-talk";
import { useVoiceChipPlayer } from "~/domain/voice-chip-player";
import { POLL_INTERVAL_MS } from "#shared/config";
import { controlLine, useControlStatus } from "~/domain/control";
import { messageOfQuery } from "#shared/paths";
import { screenKey } from "~/domain/route-key";
import { agentNameLabel, otherAnswererOf, roomTitle } from "~/domain/agents";
import { useAgentCatalogue } from "~/domain/catalogue";
import { roomFace, useAgentAvatars } from "~/domain/agent-face";
import { avatarFor, hueNamed } from "~/domain/avatars";
import { readsFromFirstLine } from "~/domain/first-line";
import { loadMarkdownRenderer } from "~/domain/markdown-load";
import { useFootInView, useOverlaid } from "~/domain/overlay";
import { keepPlace } from "bmo-ui/app/domain/fullscreen";
import { useReadMarks } from "~/domain/read-marks";
import { useHeldRoomList, useNewestReads } from "~/domain/room-list";
import { useComposerCall } from "~/domain/drafts";
import { carriedBox, movedRoom } from "~/domain/room-move";
import { removalOffered, removedRoom } from "~/domain/room-removal";
import { ROOM_BACK_MESSAGE, asksBack, asksEmbedded } from "~/domain/room-embed";
import { ROUND_ENDED, useBotEvents, useLiveRefresh, useRoomRun } from "~/domain/events";
import { firstOpening, handedLines, secretRequestsOf, useConsoleBases, useSecretForm, useSecretRequest, useSecretSaved } from "~/domain/secret-form";
import { useIsland } from "bmo-ui/app/domain/island";
import { useConfirm } from "~/domain/confirm";
import { homedJudgements, judgementsByMessage } from "~/domain/judgements";
import { CHOOSE_GUTTER } from "bmo-ui/app/domain/chooseall";
import { STABLE_GUTTER, useNarrow, useScrollGutter } from "bmo-ui/app/domain/screen";
import { useTitleBarShort } from "~/domain/title-bar";
import { stepsLanded, useBackClose } from "bmo-ui/app/domain/layers";
import { ROOM_PICTURES } from "~/domain/gallery";
import { QUOTE_ORIGINS, useQuoteOrigins } from "~/domain/quote-origins";
import { QUOTE_SELECTING } from "~/domain/quote-selecting";
import {
  echoedKeys,
  heldMessages,
  standingKeys
} from "~/domain/outbox";
import { outboxStore } from "~/domain/outbox-store";
import { keptPage, useKeptRooms } from "~/domain/room-kept";
import { useSignedLogin } from "~/domain/signed-login";
import { useQuoteSources } from "~/domain/quote-sources";
import {
  answererTypists,
  archivedRows,
  atFoot,
  agentAvatar,
  botSpeaker,
  choosingMotion,
  groupDays,
  identitySeed,
  keptRows,
  ownSpeaker,
  pendingItems,
  runPlace,
  senderIdentity,
  senderRuns,
  roundAnswer,
  useRoomFeed,
  withLives,
  wordsWrap
} from "~/domain/room";
import { useNowSeconds } from "bmo-ui/app/domain/time";
import { presenceWords, roomPresence, TYPING_BAND_PX, typingAnswerers, useLoops, usePresence, useTyping, useTypingTeller } from "~/domain/presence";
import { imageUrl } from "~/domain/urls";
import { loopDoing, outcomeLine } from "~/domain/working";
import type { ThinkingAgent } from "~/domain/working";
import { useRoomThinking } from "~/domain/account-switches";
import { useRoomWindow } from "~/domain/room-window";
import { scrollWithin } from "bmo-ui/app/domain/scroll-within";

import type { ArchivedMessage, BotEvent, ExactMessageId, Judgement, OwnerChat, Quote } from "#shared/types";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { AgentSessionAsk } from "~/domain/agent-session";
import type { WindowFrame } from "bmo-ui/app/domain/floating-window";
import type { RoomInfoTab } from "~/domain/room-info";
import type { RefreshCause, RunState } from "~/domain/events";
import type { OutboxItem } from "~/domain/outbox";
import type { PassageQuote } from "~/domain/passage-quotes";
import type { DayGroup, FeedItem, SenderRun, Speaker } from "~/domain/room";
import type { MentionAgent, MentionPerson } from "~/domain/mentions";
import type { ComposerTray } from "~/domain/room-move";
import type { AttachLimits, RoomAnswerers, RoomEntry, RoomFileLimit, RoomGovernance, RoomHead, RoomMentionable, RoomOverlay, RoomPast, RoomSessionActs } from "#shared/types";

// Another room is another screen; the rest of the address is not the room's, and a message it names is
// gone to where the room stands (docs/web.md, 「Room screen」).
definePageMeta({ key: (route) => screenKey(route, []), member: true });

const feedRef = useTemplateRef<{ $el?: HTMLElement }>("feed");
// What hands the feed's own place to the full screen hold for as long as the room stands.
let releaseFullscreen: (() => void) | null = null;

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const island = useIsland(t);
const askFirst = useConfirm();

// A member reads the conversation; writing to it follows the rooms section's write, and its session
// information and the bar's tools are the administrator's (docs/web.md, 「Access」).
const administrator = useAdministrator();
// A reader with a user of their own holds a secret space, so the clip hands their secrets.
const signedUser = useSignedUser();
const access = useSectionAccess();
const accessReady = useSectionAccessReady();

const chatId = Number(route.params.chatId);
const embedded = asksEmbedded(route.query.embed);
// Read anew as they change: the framing window moves the page to another query of the same room.
const backAsked = computed(() => embedded && asksBack(route.query.back));
// The hue the framing screen keeps for this room's letter face (docs/web.md, 「A room embedded」).
const handedHue = computed(() => (embedded ? hueNamed(route.query.color) : undefined));

function handBack(): void {
  window.parent.postMessage({ kind: ROOM_BACK_MESSAGE }, window.location.origin);
}

const roomFeed = useRoomFeed(t, chatId, () => {
  forgetKept();
  void followMove();
});
const quoteOrigins = useQuoteOrigins(chatId, roomFeed.messages);
const { state: liveState, opening: liveOpening, times: liveTimes, captions: liveCaptions, voices: liveVoices, taps: liveTaps, speaker: liveSpeaker, toggleSpeaker: toggleLiveSpeaker, toggle: toggleLive, stop: stopLive, heard: liveHeard } = useLiveTalk(chatId, t, () => sessionActs.value?.liveWaits);

watch(roomFeed.messages, liveHeard);

const liveOn = computed<boolean>(() => liveOpening.value || liveState.value !== "off");
const { current: voiceRow, state: voiceState, toggle: toggleVoice, stop: stopVoice } = useVoiceChipPlayer(chatId, (reason) => {
  const said = voiceFailureText(t, reason);

  void island.fail(new Error(said), said);
});

// Whether the talk fills the window: it begins so, and shrinking it leaves the talk as it was.
const liveFull = ref(false);

const { data: listedRooms, status: roomsStatus } = useHeldRoomList();
// The counts as the sidebar shows them, so the room opens at the first message unread by the newest count.
const rooms = useNewestReads(listedRooms);
const roomsInitial = useInitialRead(roomsStatus);
// The room's own head, which answers before the room list and for a room the list never holds (docs/web.md, 「Room
// screen」). The list's line stands over it, being read again on the room's news.
const { data: headRead, status: headStatus } = useFetch<RoomHead | null>(`/api/rooms/${chatId}/head`, { key: `room-head:${chatId}`, lazy: true, server: false, default: () => null });
const headInitial = useInitialRead(headStatus);
const shownRoom = computed(() => rooms.value.find((room) => room.chatId === chatId) ?? headRead.value);
// Whether the reader may change this room at all: every room but another account's private room or a sealed one,
// which the administrator reads alone and which stands read-only for him as for a reader whose rooms section only
// reads (docs/web.md, 「Access」). Until the head or the list says, the room stands read-only, so nothing is offered
// that the routes would refuse; a room neither names is judged by the routes alone.
const roomWritable = computed<boolean>(() => shownRoom.value?.writable ?? (!headInitial.value && !roomsInitial.value));
const writable = computed<boolean>(() => roomWritable.value && roomMayWrite(access.value, administrator.value, accessReady.value));
// What the administrator changes of a room as its administrator, its pin, its providers and mode and a forward of any
// message, stands where he may change the room.
const manages = computed<boolean>(() => administrator.value && roomWritable.value);
// Whether the reader governs the room, as the receiver judges it (docs/web.md, 「Access」): the delete of any message and
// the room's picture stand by it for anyone who writes here, and the removal for the administrator alone. Until it is
// read nobody governs, so no control stands that the receiver would refuse.
const { data: governance } = useFetch<RoomGovernance>(`/api/rooms/${chatId}/governance`, { key: `room-governance:${chatId}`, lazy: true, server: false, default: () => ({ governs: false }) });
const governs = computed<boolean>(() => governance.value.governs && writable.value);
const removable = computed<boolean>(() => removalOffered(manages.value && governs.value, shownRoom.value));

const { link: controlState, reachable, read: readControl } = useControlStatus();

// Whose room this is and whose senders are the signed-in person's own, answered by this app itself and carried in the
// page's own payload, so a refresh has them before the first render rather than a round trip later: the side every
// message stands on hangs on it.
const { data: owner } = useFetch<OwnerChat>("/api/owner", {
  key: "owner",
  default: () => ({ chatId: null, senderId: null, senders: [], administrator: false, questions: false, questionRoom: null, name: null })
});
// What has been handed to the bot and is not standing in the archive yet: it is in the feed
// from the moment send is pressed, marked as on its way.
const outbox = ref<OutboxItem[]>([]);
// The same lines kept in this browser, so a reload or a closed tab loses none of them (docs/web.md,
// the room screen's section on what the browser keeps). Every change of the lines is written there by a
// reader who writes here; nothing is kept for a member who only reads.
const keptOutbox = outboxStore();

// Whether the room was given another number and this screen is on its way there (followMove): the box takes nothing
// more, and what the lines come to is the next screen's to keep.
const leaving = ref(false);

watch(outbox, (items) => {
  if (writable.value && !leaving.value) {
    void keptOutbox.save(chatId, items);
  }
});
// Whether something is being dragged over the room. The box itself holds the words and files.
const dragging = ref(false);
const selecting = ref(false);
const selected = ref<Set<string>>(new Set());
// Where a range starts: the last message picked up by hand.
const anchor = ref<string | null>(null);
// The message the next send answers, and the row a pressed quote has just brought into view.
const replyTarget = ref<Quote | null>(null);
// The row whose words the reader asked to quote: a finger's hold there is the browser's own selection rather than
// choosing, so a part can be picked without entering choosing first (docs/web.md, the room screen's section on quoting
// passages).
const quotingKey = ref<string | null>(null);
// The passages quoted to go with the next message, kept for the room while the console stands (docs/web.md, the room
// screen's section on quoting passages).
const passageQuotes = useState<PassageQuote[]>(`room-quotes:${chatId}`, () => []);
const quoteSelecting = ref(false);
const quoteSource = useQuoteSources();
const flashKey = ref<string | null>(null);
const composer = useTemplateRef<{ focus: () => void; attach: (files: File[]) => void; clear: (options?: { keepPreviews?: boolean }) => void; handOver: () => ComposerTray; takeOver: (tray: ComposerTray) => void }>("composer");

// A reply to a notice seeded this room's draft and asks for its box: the keyboard goes there once the box stands, the
// caret after the line the press put in, and the ask is let go (docs/web.md, 「The side panel」).
const composerCall = useComposerCall();

watch(
  [composerCall, () => composer.value],
  ([called, box]) => {
    if (called !== chatId || box === null) return;

    composerCall.value = null;
    box.focus();
  },
  { immediate: true, flush: "post" }
);
const composerFoot = useTemplateRef<HTMLElement>("composerFoot");

// What the box says while it holds nothing: the drop hint under a drag; for the administrator, the bot's
// own line where it does not answer; and for a member who writes here, the plain label, since what the bot
// answers is not read for a member.
const composerPlaceholder = computed<string>(() => {
  if (administrator.value && !reachable.value) return controlLine(t, controlState.value);
  if (dragging.value) return t("room.placeholder.drop_here");

  return t("room.label.messages");
});

// The input bar holds itself inside what is visible, whatever the browser lays over the page's foot (docs/web.md,
// 「Layout fundamentals」).
useFootInView(composerFoot);
const roomHead = useTemplateRef<HTMLElement>("roomHead");
const roomNavbar = useTemplateRef<HTMLElement>("roomNavbar");

// Whether a keyboard overlays the foot of the window, where the input bar keeps no room for the gesture
// bar the keyboard stands over.
const overlaid = useOverlaid();

// What the bars floating over the conversation take of its top and foot, which the conversation
// keeps as room at its top and foot and as the scroll padding a held row and the end keep clear of.
const headHeight = ref(0);
const footHeight = ref(0);
const chooseRow = useTemplateRef<HTMLElement>("chooseRow");
const chooseHeight = ref(0);

// Whether the reader stands away from the room's end — scrolled back, held at a long answer's first
// line, or reading a stretch of the room that stops short of its end — which is when the way down
// stands. The follower says so for the scroll, and never while its own glide is carrying the reader.
const awayFromEnd = ref(false);
const standingAway = computed<boolean>(() => awayFromEnd.value || roomFeed.newer.value);

// Which way the reader last scrolled, and the way down stands only while they are not going up:
// it goes as they scroll up and comes back as they scroll down short of the end. A reader who has
// not scrolled since standing away — brought there by a quote or a date — sees it at once.
const scrolledUp = ref(false);
const wayDownShown = computed<boolean>(() => standingAway.value && !scrolledUp.value);

// How many messages arrived at the end while the reader stood away, counted on the way down.
const unseen = ref(0);

watch(standingAway, (away) => {
  if (!away) {
    scrolledUp.value = false;
    unseen.value = 0;
  }
});

// How far the send button's trailing edge stands in from the panel's, which the way down's own
// trailing edge keeps; a room with no input keeps the container's own side room.
const wayDownEnd = ref(16);

// The owner's words standing as the input box stood, for the frame before their row takes its box
// over; and the rows flying out of the input box, with how they fly.

// The rows that have just arrived at the end of the room being read, which come in rising. Nothing
// stands as arrived before the room has taken its opening place (opened, below).
const arrivals = ref<ReadonlySet<string>>(new Set());
// Whether the rows' tails take their new places at once: while the room opens or is read back, not as
// it takes a round's arrivals.
const tailsStill = ref(true);
const ARRIVALS_AT_ONCE = 5;

// The room the feed's scrollbar takes, kept at the bar's trailing edge as well, so the column the
// bar's contents stand in is the column the feed's rows stand in and the choosing marks line up.
const feedGutter = useScrollGutter(scroller);

// The bars run over the gutter to the panel's edge, so the scrollbar's track is shortened by each
// bar's height and runs between them. Only a scrollbar drawn from the WebKit parts has a track to
// shorten, and those parts are drawn only where the standard scrollbar properties stand at auto, so
// they are reset in the browsers that have the parts and nowhere else, as important since the
// console's own setting of them stands outside every layer; the parts wear the console's own thin
// look (main.css). A touch screen keeps its own scrollbar, which lies over the feed and takes no
// room, where the parts would draw one that takes a gutter.
const TRACK_BETWEEN_BARS = [
  "pointer-fine:supports-[selector(::-webkit-scrollbar)]:[scrollbar-width:auto]!",
  "pointer-fine:supports-[selector(::-webkit-scrollbar)]:[scrollbar-color:auto]!",
  "[&::-webkit-scrollbar-track]:mt-(--room-head)",
  "[&::-webkit-scrollbar-track]:mb-(--room-foot)"
].join(" ");

// How long a row a quote brought into view stays marked.
const FLASH_MS = 1600;
// Where the keyboard stands in the feed. The rows are peers, so the feed is one tab stop and
// the arrows walk it; with nothing focused yet that stop is the newest message.
const focusedKey = ref<string | null>(null);

// What the bot is doing in this room right now.
const { current, outcome } = useRoomRun(chatId, {
  onJudgement: (judgement: Judgement) => roomFeed.addLiveJudgement(judgement),
  onSettled: () => settle(),
  // A round that sent its answer stands its row until that answer is in the feed, found as its row finds it.
  answered: (run: RunState) => roundAnswer(run, (otherAnswererOf(run.speaker) ?? botSpeaker(roomFeed.messages.value)).id, roomFeed.messages.value) !== undefined
});

const { pins, pinnedShown, pinnedLine, pinnedTip, readPins, stepPinned, itemOf, reactToMessage, pinMessageAsReader, resendMessageAsReader, editing, editingOpen, editMessageOf, saveEdit, editRow, removeMessage, forwardingOpen, forwardingRooms, forwardingDescription, forwardMessageOf, saveForward } = useRoomReaderActs({ chatId, island, askFirst, roomFeed, rooms, items: computed(() => items.value), jumpTo: (messageId) => jumpTo(messageId) });

// The room's verdicts by the message they stand under, wherever the gate filed it (docs/web.md, the room screen's
// verdicts).
const judgementIndex = computed(() => judgementsByMessage(homedJudgements(roomFeed.messages.value, roomFeed.judgements.value)));

// The room's own name, as every screen calls it, and the picture the receiver keeps for it; an agent's private room is
// its agent's name and face (docs/web.md, 「An agent's private room stands as its agent」).
const title = computed<string>(() => shownRoom.value?.title ?? (headInitial.value || roomsInitial.value ? t("room.status.room_loading") : roomTitle(t, rooms.value, chatId)));
// The pictures the reader sees, every chat agent's face laid in (docs/web.md, 「Profile photos」).
const avatars = useAgentAvatars();
const roomAgent = computed<string | null>(() => shownRoom.value?.agent ?? null);
const roomAvatar = computed(() => roomFace(avatars.value, { chatId, title: title.value, agent: roomAgent.value }, handedHue.value));
// The room's people's presence, on the head's picture and in words (docs/web.md, 「Presence and typing」).
const presenceHeld = usePresence();
const { now: presenceNow } = useNowSeconds(60_000);
const presenceHere = computed(() => roomPresence(presenceHeld.value.get(chatId), signedUser.value));
// The head's dot in the colour of its state, a step lighter under the pointer and lighter again pressed.
const presenceDot = computed<string>(() =>
  presenceHere.value.best === "away" ? "bg-warning hover:bg-warning/75 active:bg-warning/60" : "bg-success hover:bg-success/75 active:bg-success/60"
);
const presenceLine = computed<string | null>(() => presenceWords(t, presenceHere.value, presenceNow.value * 1000));

// Every picture of the feed opens in the room's own viewer, which walks the whole room's pictures.
const pictureViewer = useTemplateRef<{ show: (messageId: ExactMessageId, title: string, place?: number) => Promise<void> }>("pictureViewer");

provide(ROOM_PICTURES, {
  open: (messageId: ExactMessageId, named: string, place?: number) => void pictureViewer.value?.show(messageId, named, place)
});
provide(QUOTE_ORIGINS, quoteOrigins);
provide(QUOTE_SELECTING, quoteSelecting);

// The viewer's and the room information's show-in-message: the message the picture or the file went out in, once
// what stood over the screen has closed and its step in the history has been taken back, brought into view and
// marked as a quote's is.
async function showInMessage(messageId: ExactMessageId): Promise<void> {
  infoOpen.value = false;
  await nextTick();
  await stepsLanded();
  await jumpTo(messageId);
}

// Whether this room is a group, where the chat agent listens through its window and passes rounds over without
// a word (docs/web.md, 「The window's time left stands in the top bar」); none until the room's head says so.
const group = computed<boolean>(() => headRead.value?.oneToOne === false);
const listeningWindow = useRoomWindow(chatId, () => group.value);

// Asking a worker a question remains available in the owner room.
// The room the signed-in person's job questions are answered in: the owner's chat, or their own private room.
const questionsHere = computed<boolean>(() => owner.value.questionRoom === chatId);
// Whether the room's typing picture stands, its fade out included, as the picture tells it.
const typingStanding = ref(false);
// The height of the band the room's typing picture floats in: the picture's room while it stands and none otherwise,
// so the conversation's end stands as far above the input bar as the picture needs (docs/web.md, 「Presence and
// typing」).
const typingBand = computed<number>(() => (typingStanding.value ? TYPING_BAND_PX : 0));
// The reader's own writing in the box, told to the room's other readers (docs/web.md, 「Presence and typing」).
const typingTeller = useTypingTeller(chatId, writable);

// The part of the screen the conversation is read in: under the top bar and over the input bar, across the room.
function questionArea(): WindowFrame | null {
  const head = roomNavbar.value?.getBoundingClientRect();
  const foot = composerFoot.value?.getBoundingClientRect();

  if (head === undefined || foot === undefined) return null;

  return { left: foot.left, top: head.bottom, width: foot.width, height: Math.max(0, foot.top - head.bottom) };
}

// The room's menu gives the keyboard back to its button as it closes, a moment after it has gone; an entry that opened a
// sheet or a dialog keeps it instead, so the hand-back never takes it from a field typed in there (docs/web.md, the
// room screen's title bar).
const roomMenuContent = { align: "start" as const, onCloseAutoFocus: keepDialogFocus };

// Whether this room's menu carries the entry for the reader's own BMO beside it, and whose conversation it opens
// (docs/web.md, the room screen's overlay): the console's server answers it, holding the entry away from
// a chat service's room and from every private room. Read as the room opens, like the room's file limit; until the
// answer comes the entry stands nowhere, and a room whose standing cannot be told holds none.
const { data: roomOverlay } = useFetch<RoomOverlay>(() => `/api/rooms/${chatId}/overlay`, {
  key: `room-overlay-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ stands: false, supervisor: null, label: null, room: null })
});
const overlayStands = computed<boolean>(() => roomOverlay.value.stands);

const narrow = useNarrow();
const short = useTitleBarShort();
// What is under way for this room: whether its list stands open, and how many, for the menu's entry on a narrow screen.
const backgroundOpen = ref(false);
const backgroundCount = ref(0);
const menuItems = computed<DropdownMenuItem[][]>(() => [
  [
    // On a short bar the pinned button stands here, first, and on a narrow screen what waits after it, so the bar
    // keeps room for the room's name (docs/web.md, 「What was done to a message」 and the room screen's list of what is
    // under way).
    ...(short.value && pinnedShown.value !== null ? [{ label: t("room.label.pinned_count", { n: countText(pins.value.length) }), icon: "i-material-symbols-keep", onSelect: stepPinned }] : []),
    ...(narrow.value && (administrator.value || governs.value) && backgroundCount.value > 0
      ? [{ label: t("room.label.background_count", { n: countText(backgroundCount.value) }), icon: "i-material-symbols-pending-actions", onSelect: () => { backgroundOpen.value = true; } }]
      : []),
    { label: t("room.action.find"), icon: "i-material-symbols-search", onSelect: openFind },
    // The reader's own BMO beside the room, a private conversation over it, where the console's server says this room
    // carries it (docs/web.md, the room screen's overlay).
    ...(overlayStands.value ? [{ label: t("room.action.overlay"), icon: "i-material-symbols-chat-bubble-outline", onSelect: () => { overlayOpen.value = true; } }] : []),
    // Adding to the room's people, for a reader the dialog would hold something for: people where the room's check
    // lets them in, supervisors where the administrator may change the room, which stands also where a messenger
    // carries it (docs/web.md, the room screen's section on opening a room and letting people in).
    ...(writable.value && (entry.value.letIn || (entry.value.messenger && manages.value)) ? [{ label: t("members.action.let_in"), icon: "i-material-symbols-person-add-outline", onSelect: openLetIn }] : []),
    { label: t("room.action.choose_messages"), icon: "i-material-symbols-checklist", onSelect: startSelecting },
    { label: t("room.action.copy_all"), icon: "i-material-symbols-content-copy-outline", onSelect: () => void copyAll() },
    // The pinned order is one list for every reader, so only the administrator sets it (docs/web.md, the room
    // screen's pin).
    ...(manages.value ? [pinned.value
      ? { label: t("room.action.unpin"), icon: "i-material-symbols-keep-off-outline", onSelect: () => void pin(false) }
      : { label: t("room.action.pin"), icon: "i-material-symbols-keep-outline", onSelect: () => void pin(true) }] : []),
  ],
  // The session of a supervisor answering the room, handed over or reset, in its default one-to-one room alone, and in
  // any other room the clearing of its record, in a group of its own (docs/web.md, 「A supervisor's session handed over
  // or reset」, 「Clearing a room's record」).
  ...(sessionItems.value.length > 0 ? [sessionItems.value] : []),
  // Removing the room's registration stands last, in a group of its own (docs/web.md, the room
  // screen's registration removal).
  ...(removable.value ? [[{ label: t("room.action.remove_registration"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => { removalOpen.value = true; } }]] : [])
]);
// The supervisors answering the room whose session the reader may hand over or reset, read as the screen opens.
const { data: sessionActs } = useFetch<RoomSessionActs>(`/api/rooms/${chatId}/session-agents`, { key: `session-agents:${chatId}`, lazy: true, server: false, default: () => ({ ownRoom: false, agents: [], live: false }) });
const sessionAsk = ref<AgentSessionAsk | null>(null);
const sessionOpen = ref(false);
const clearRecord = useRoomClear();
const sessionItems = computed(() =>
  roomSessionItems(
    t,
    sessionActs.value ?? { ownRoom: false, agents: [], live: false },
    chatId,
    governs.value,
    (ask) => {
      sessionAsk.value = ask;
      sessionOpen.value = true;
    },
    () => void clearRecord(chatId, title.value)
  )
);
// Whether the room stands in the pinned order, as the room list read it.
const pinned = computed(() => listedRooms.value.some((room) => room.chatId === chatId && room.pinned));

// The room pinned or let go; the receiver writes the order, and every room list reads it again from there.
async function pin(on: boolean): Promise<void> {
  try {
    await $fetch(`/api/rooms/${chatId}/pin`, { method: "POST", body: { pinned: on } });
    await refreshNuxtData("rooms");
  } catch (error) {
    island.fail(error, t(on ? "room.error.pin_failed" : "room.error.unpin_failed"));
  }
}

// The room information the room's name opens, and the tab it last showed while this screen stands (docs/web.md, the
// room screen's room information).
const infoOpen = ref(false);
const infoTab = ref<RoomInfoTab>("members");

function openInfo(tab: RoomInfoTab): void {
  infoTab.value = tab;
  infoOpen.value = true;
}

// A room list's menu opens the room information on this screen by `?info` (docs/web.md, 「A room's menu in a room
// list」): the sheet opens on its members tab, and the address drops the word so a reload opens the room alone.
watch(
  () => (Number(route.params.chatId) === chatId ? route.query.info : undefined),
  (asked) => {
    if (asked === undefined) return;

    openInfo("members");
    void router.replace({ query: { ...route.query, info: undefined } });
  },
  { immediate: true }
);

// What the reader may do to the room's members, read as the screen opens; the members tab reads it again with them.
const { data: entry } = useFetch<RoomEntry>(`/api/rooms/${chatId}/entry`, { key: `room-entry:${chatId}`, lazy: true, server: false, default: () => ({ letIn: false, takeOut: false, messenger: false, leaves: false }) });
// The dialog that lets people in, standing over the room information's members tab.
const letInOpen = ref(false);

function openLetIn(): void {
  openInfo("members");
  letInOpen.value = true;
}

// A room the reader has left is no longer theirs to read: the list drops it and the screen goes home.
async function roomLeft(): Promise<void> {
  await refreshNuxtData("rooms");
  await navigateTo("/");
}
const overlayOpen = ref(false);
const removalOpen = ref(false);
// The room's registration was removed while this screen's own removal dialog stood open.
const removed = ref(false);

// A room whose registration was removed — from this dialog or from another device — is gone, so its
// screen goes home and says why; where this screen's removal dialog is open, once that is closed,
// so what the removal took stays to be read.
function leaveRemoved(): void {
  forgetKept();
  island.say({ title: t("room.message.room_removed"), tone: "warning" });
  void router.replace("/");
}

const { followMove, following } = useRoomFollowMove({ chatId, leaving, writable, keptOutbox, forgetKept, outbox, replyTarget, composer, pump: () => pump(), route, router });

// What the screen of the room's old number held in its box stands in this one's.
watch(
  composer,
  (box) => {
    const left = box === null ? null : carriedBox(chatId);

    if (box === null || left === null) return;
    if (left.tray !== null) box.takeOver(left.tray);

    replyTarget.value ??= left.reply;
  },
  { immediate: true, flush: "post" }
);

useBotEvents((event) => {
  if (movedRoom(event) === chatId) void followMove();
  if (removedRoom(event) !== chatId) return;

  if (removalOpen.value) {
    removed.value = true;
  } else {
    leaveRemoved();
  }
});

watch(removalOpen, (open) => {
  if (!open && removed.value) leaveRemoved();
});

// Who the input box offers an @ (docs/web.md, the room screen's section on mentions): everyone the room lists, beside
// anyone who spoke in it that the list leaves out, the reader's own senders left out, and the agents answering it — every supervisor the
// room names, the default answerer where it names none — each by its label. A name written into the words is what the receiver reads: a registered label or wake word.
const { agents: catalogue } = useAgentCatalogue();
// The room's agents for the mention list, by the names the receiver gives its answerers (docs/web.md, the room screen's
// mention section): each is called by the agent's own label and wears the picture the catalogue gives it, never by a
// room's own title — a chat session registered for one room is labeled by that room, and the agent is not.
// The largest file the room takes, by the chat service declaring it (docs/web.md, the room screen's input box): the
// console holds no limit of its own, so a file past the room's is turned away in the box, and any file goes where the
// room's chat services declare none or the read has not come back, the receiver then holding a file to it itself.
const { data: roomFileLimit } = useFetch<RoomFileLimit>(() => `/api/rooms/${chatId}/file-limit`, {
  key: `room-file-limit-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ limit: null })
});
const attachLimits = computed<AttachLimits>(() => ({ largest: roomFileLimit.value.limit, most: null }));
const { data: roomAnswerers } = useFetch<RoomAnswerers>(() => `/api/rooms/${chatId}/answerers`, {
  key: `room-answerers-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ default: "", voice: null, agents: [] })
});
const { data: roomMentionable } = useFetch<RoomMentionable>(() => `/api/rooms/${chatId}/mentionable`, {
  key: `room-mentionable-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ people: [] })
});
const mentionPeople = computed<MentionPerson[]>(() => {
  const listed = roomMentionable.value.people.filter((one) => one.person === null || !owner.value.senders.includes(one.person));
  const named = new Set(listed.map((one) => one.name));
  const said = roomFeed.messages.value
    .filter((message) => message.agent !== true && message.notice !== true && (message.senderId === null || !owner.value.senders.includes(message.senderId)));
  const spoke = new Map<string, (typeof said)[number]>();

  for (const message of said) {
    if (!spoke.has(message.senderName)) spoke.set(message.senderName, message);
  }

  return [
    ...listed.map((one) => ({
      name: one.name,
      person: one.person,
      avatar: avatarFor(avatars.value, "person", one.face, one.name, one.account === null ? one.face : Number(one.account))
    })),
    ...[...spoke.values()].filter((message) => !named.has(message.senderName)).map((message) => ({
      name: message.senderName,
      person: null,
      avatar: avatarFor(avatars.value, "person", message.senderId, message.senderName, identitySeed(senderIdentity(message)))
    }))
  ];
});
const mentionAgents = computed<MentionAgent[]>(() => {
  const named = roomAnswerers.value;
  const names = [...new Set([named.default, ...named.agents.map((answerer) => answerer.name)])].filter((name) => name !== "");

  return names.map((name) => ({
    name,
    label: agentNameLabel(t, { name, label: catalogue.value.agents.find((agent) => agent.name === name)?.label }),
    avatar: agentAvatar(avatars.value, name)
  }));
});
const mentionSources = computed(() => ({ people: mentionPeople.value, agents: mentionAgents.value }));

// Whom the console speaks as here: the signed-in person, so a message on its way reads as the one that replaces it —
// named and drawn as their own last line here, else by the name their account is shown by.
const speaker = computed<Speaker>(() => ownSpeaker(roomFeed.messages.value, owner.value.senderId, owner.value.name ?? t("room.label.me")));

// The mode the screen goes into to pick messages is a layer of the back gesture like anything
// floating over the room, which registers on its own: one press apiece, and only when none of
// them stands does a press leave the room.
useBackClose(selecting, () => stopSelecting());

// The chat agent's name as its own answer in this room wears it.
const liveAgentName = computed(() => botSpeaker(roomFeed.messages.value).name);

// The agents the room's answerer typing marks say are writing, as the typing picture draws them among the people writing.
const typingHeld = useTyping();
const agentTypists = computed(() => answererTypists(typingAnswerers(typingHeld.value.get(chatId)), roomFeed.messages.value, avatars.value, t));

// The key each message the owner sent stands under for its whole life: the key of the line that stood for it while
// it went, taken the moment the message takes that line's place and kept after the line is let go, so the message is
// the one row it already was and is never drawn again (docs/web.md, the room screen's section on a message being
// sent). It is read before the feed is drawn, so no frame stands the message under a key of its own.
const lives = shallowRef<ReadonlyMap<ExactMessageId, string>>(new Map());

watch(
  () => [outbox.value, roomFeed.messages.value, speaker.value.id] as const,
  ([items, messages, speakerId]) => {
    const found = [...standingKeys(items, messages, speakerId)].filter(([messageId]) => !lives.value.has(messageId));

    if (found.length > 0) lives.value = new Map([...lives.value, ...found]);
  },
  { immediate: true }
);
// The archived messages the feed stands: all of them but the ones a line on its way still stands for, a photo's
// message whose picture the archive has not kept yet among them (docs/web.md, the room screen's section on a
// message being sent).
const shownMessages = computed<ArchivedMessage[]>(() => {
  const held = heldMessages(outbox.value, roomFeed.messages.value, speaker.value.id);

  return held.size === 0 ? roomFeed.messages.value : roomFeed.messages.value.filter((message) => !held.has(message.messageId));
});
// The archive's rows, kept apart from the messages on their way, so sending one, its being sent and
// its being checked hand every row already standing the same row and draw none of them again; a read
// of the archive hands back the same row for every message it left as it was (docs/web.md, 「What
// arrives comes in at the end」).
const archived = computed<FeedItem[]>((standing) =>
  keptRows(
    standing,
    withLives(archivedRows(
      shownMessages.value,
      judgementIndex.value,
      imageUrl,
      avatars.value,
      // Which senders the feed reads as the signed-in person's own, and so which rows stand on the right
      // (docs/web.md, 「Which messages stand on the right」). It is this app's own answer rather than the bot's,
      // because the side a message stands on is decided as the row is drawn and a screen that waited on the bot would
      // lay the whole room out on one side and turn it over seconds later, or never while the bot is down.
      owner.value.senders
    ), lives.value)
  )
);
// The messages on their way, as the rows they stand as: the pictures of one press are one row. A line whose message the
// archive already carries stands no longer, even while its send is still out, so the archived message takes its place
// rather than standing beside it (docs/web.md, the room screen's section on a message being sent).
const pendingRows = computed<FeedItem[]>(() => {
  const echoed = echoedKeys(outbox.value, roomFeed.messages.value, speaker.value.id);

  return pendingItems(outbox.value.filter((held) => !echoed.has(held.key)), speaker.value, avatars.value);
});
// A line on its way stands at the foot, in the last day where its own is earlier (docs/web.md, 「The line's
// day」).
const days = computed<DayGroup[]>(() => atFoot(t, groupDays(t, archived.value), pendingRows.value));

// Where the room's line begins, asked once the reader has reached its oldest message: the chat services the room's
// past comes over from, each a service of the room that reads a room's past back; none elsewhere. Where that could not be learned the
// line says nothing, rather than calling the oldest message the conversation's start on a guess.
const lineBegins = computed<boolean>(() => !roomFeed.older.value && days.value.length > 0);
const past = ref<RoomPast | null>(null);
const lineBeginsText = computed<string>(() => {
  const readers = past.value?.readers ?? null;

  if (readers === null) return "";

  return readers.length > 0 ? t("room.status.held_from", { services: readers.join(", ") }) : t("room.status.start_of_talk");
});

watch(
  lineBegins,
  async (reached) => {
    if (!reached || past.value !== null) return;

    past.value = await $fetch<RoomPast>(`/api/rooms/${chatId}/past`).catch(() => ({ readers: null }));
  },
  { immediate: true }
);

// The days as the feed stands them, each as its senders' runs (docs/web.md, 「One sender's run is one
// block」).
const dayRuns = computed<{ key: string; day: DayGroup; runs: SenderRun[] }[]>(() =>
  days.value.map((day) => ({ key: day.key, day, runs: senderRuns(day.items, `day:${day.key}`) }))
);

// The supervisors whose loop runs as the room's one thinking line stands them, the earliest first, for a reader who
// left the line on. While the stream cannot say its record is current none stands. What each is doing is what its
// loop's event says.
const loops = useLoops();
const roomThinking = useRoomThinking();
const thinkingOpen = useState("room-thinking-open", () => true);
const thinkingAgents = computed<ThinkingAgent[]>(() => {
  if (!roomThinking.value || !current.value) return [];

  const held = [...(loops.value.get(chatId)?.values() ?? [])].sort((one, other) => one.since - other.since);
  const typists = answererTypists(held, roomFeed.messages.value, avatars.value, t);

  return held.map((loop, at) => {
    const { key, name, face } = typists[at]!;

    return { key, name: name!, face, ...loopDoing(t, loop) };
  });
});

// Which rows arrive, read off the rows standing before and after each change (docs/web.md, 「What
// arrives comes in at the end」). Only rows standing after the last row already there are new at the
// end; rows read in by paging, by opening the room or by going to a message, and the rows of a
// stretch read back down to the end, come in still. A row taking the place of the owner's message
// on its way is that message, and comes in still; one of theirs flying out of the input box flies.
watch(
  () => ({
    keys: dayRuns.value.flatMap((entry) => entry.runs.flatMap((run) => run.rows.map((row) => row.key))),
    pending: pendingRows.value.map((row) => row.key),
    // Rows read over a saved copy come in still, as rows of a stretch read back do.
    back: roomFeed.newer.value || roomFeed.kept.value
  }),
  (now, last) => {
    const before = last ?? { keys: [], pending: [], back: false };

    // A room with nothing in it yet takes its first rows as arrivals; any other takes only what
    // stands after the last row it already had.
    const known = new Set(before.keys);
    const after = now.keys.findLastIndex((key) => known.has(key));
    const fresh = before.keys.length === 0 ? now.keys : after === -1 ? [] : now.keys.slice(after + 1).filter((key) => !known.has(key));

    tailsStill.value = !opened.value || before.back || now.back || fresh.length > ARRIVALS_AT_ONCE;

    if (!opened.value || before.back || now.back) {
      return;
    }

    const pending = new Set(now.pending);
    const handedOver = before.pending.some((key) => !now.keys.includes(key));
    const rows = new Map(dayRuns.value.flatMap((entry) => entry.runs.flatMap((run) => run.rows)).map((row) => [row.key, row]));
    const rising = fresh.filter((key) => !pending.has(key) && !(handedOver && rows.get(key)?.look.side === "right"));

    // More rows at once than a round says is the room being read back — a page landing after a read
    // that failed, a stream that came back — and nothing of it rises.
    if (rising.length === 0 || fresh.length > ARRIVALS_AT_ONCE) {
      return;
    }

    arrivals.value = new Set([...arrivals.value, ...rising]);
    openArrivedRequest(rising.map((key) => rows.get(key)).filter((row) => row !== undefined));

    // A message arriving while the reader stands away is counted on the way down.
    if (awayFromEnd.value) {
      unseen.value += rising.filter((key) => rows.has(key)).length;
    }

    // A row rises once, as it first stands.
    setTimeout(() => {
      arrivals.value = new Set([...arrivals.value].filter((key) => !rising.includes(key)));
    }, 1000);
  }
);

// A request for a secret arriving at the end of the room open in front opens the form for its first request, once
// for each message in this tab; one read in by paging or opening the room opens nothing (docs/web.md, the secret
// store section).
const secretForm = useSecretForm();
const secretSaved = useSecretSaved();
const consoleBases = useConsoleBases();
const requestSecret = useSecretRequest();

function openArrivedRequest(arrived: readonly FeedItem[]): void {
  if (!manages.value || document.visibilityState !== "visible" || secretForm.value.open || document.querySelector("[role=dialog]:not([data-state=closed])") !== null) {
    return;
  }

  for (const row of arrived) {
    const request = row.pending === null ? secretRequestsOf(row.text, row.formats, consoleBases.value)[0] : undefined;

    if (request !== undefined && firstOpening(`${chatId}:${row.messageId}`)) {
      requestSecret(request, chatId, row.sentAt);

      return;
    }
  }
}

// A save from a request answered over this room puts the pack's line in it, the way words typed here go.
watch(secretSaved, (saved) => {
  if (saved === null || saved.target.kind !== "request" || saved.target.room !== String(chatId)) return;

  void send({ text: handedLines(t, [saved.handed], true), files: [] }, false);
});

// Every row the feed is showing, in the order they stand.
const rowKeys = computed<string[]>(() => days.value.flatMap((day) => day.items).map((item) => item.key));

const rovingKey = computed<string | null>(() => {
  const held = focusedKey.value;

  return held !== null && rowKeys.value.includes(held) ? held : (rowKeys.value.at(-1) ?? null);
});

async function moveFocus(key: string, delta: number): Promise<void> {
  const next = rowKeys.value[rowKeys.value.indexOf(key) + delta];

  if (next === undefined) {
    return;
  }

  focusedKey.value = next;
  await nextTick();
  document.querySelector<HTMLElement>(`[data-message="${next}"]`)?.focus();
}

// Choosing and copying are about what the room holds, so a message still on its way is not in
// this list.
const items = computed<FeedItem[]>(() =>
  days.value.flatMap((day) => day.items).filter((item) => item.pending === null)
);
const itemKeys = computed<string[]>(() => items.value.map((item) => item.key));

// The last line standing when a talk began, which its own lines follow.
const liveSince = ref<string | null>(null);

watch(liveOn, (on) => {
  liveFull.value = on;

  if (!on) return;

  stopVoice();
  liveSince.value = items.value.findLast((item) => item.messageId !== null)?.key ?? null;
});

const voiceNumbered = (number: number | undefined) => (number === undefined ? undefined : liveVoices.value.voices.get(number));

// The message the person's last words are kept as, once the room holds it.
const keptSaying = computed(() => {
  const { messageId } = liveCaptions.value;

  return messageId === undefined ? undefined : items.value.find((item) => item.messageId === messageId);
});
const livePerson = computed(() => spokenName(t, speaker.value.name, voiceNumbered(liveCaptions.value.voice), liveCaptions.value.messageId, keptSaying.value));

const liveLines = computed(() => {
  if (!liveOn.value) return [];

  const since = liveSince.value === null ? -1 : items.value.findIndex((item) => item.key === liveSince.value);

  // A window of the history that no longer holds where the talk began shows none of it.
  if (liveSince.value !== null && since === -1) return [];

  const lines = items.value.slice(since + 1).flatMap((item) => {
    if (item.notice || item.thinking || item.deleted) return [];
    if (item.sounds !== undefined) return [{ key: item.key, name: soundName(t, item.sounds), words: "" }];

    const words = item.transcript ?? item.shownText;
    const voice = item.messageId === null ? undefined : voiceNumbered(liveVoices.value.lines.get(item.messageId));

    return words.trim() === "" ? [] : [{ key: item.key, name: lineName(t, item.senderName, voice, item), words }];
  });

  // Words being said, or kept and not yet among the room's messages, stand last.
  if (liveCaptions.value.person !== "" && keptSaying.value === undefined) lines.push({ key: "saying", name: livePerson.value, words: liveCaptions.value.person });

  return lines;
});

// Ending a talk whose microphone is still opening takes the toggle's own way out.
function stopTalk(): void {
  if (liveState.value === "off") toggleLive();
  else stopLive();
}

async function jumpFromTalk(messageId: ExactMessageId): Promise<void> {
  liveFull.value = false;
  await nextTick();
  await jumpTo(messageId);
}

// How far the reader has read, told to the server as messages come into sight, which moves the
// room's unread count in the sidebar (docs/web.md, 「Sidebar」). Nothing is marked until the room has
// taken its opening place, so the end it passes on the way to the first unread message is not read.
const opened = ref(false);
// Whether the saved copy stood on this screen, which keeps the list in view while the room's read replaces it.
const keptStood = ref(false);
// The opening view is never animated: the end is pinned at once until the reader first touches the
// page, and only then do arriving rows glide as they otherwise would.
let opening = true;

useReadMarks({
  chatId,
  viewport: scroller,
  messages: roomFeed.messages,
  rows: () => new Set(items.value.flatMap((item) => (item.messageId === null ? [] : [item.messageId]))),
  newer: roomFeed.newer,
  away: awayFromEnd,
  // A saved copy in view is not yet the room being read.
  settled: computed(() => opened.value && !roomFeed.kept.value)
});

// The room's newest messages saved for its next opening (docs/web.md, 「Room screen」, the saved copy): gathered for a
// moment as they change, and only while the feed stands at the room's end on what the server answered.
const keptRooms = useKeptRooms();
const login = useSignedLogin();
const loginOpened = login.value;
const KEEP_AFTER_MS = 1000;
let keeping: ReturnType<typeof setTimeout> | null = null;

watch([roomFeed.messages, roomFeed.older, roomFeed.newer, roomFeed.fresh], () => {
  if (import.meta.client && roomFeed.fresh.value) keeping ??= setTimeout(keepRoom, KEEP_AFTER_MS);
});

function stopKeeping(): void {
  if (keeping !== null) clearTimeout(keeping);

  keeping = null;
}

function keepRoom(): void {
  stopKeeping();

  if (loginOpened === null || leaving.value || !roomFeed.fresh.value || roomFeed.newer.value) return;

  if (roomFeed.messages.value.length === 0) {
    forgetKept();
  } else {
    void keptRooms.save(loginOpened, chatId, keptPage(roomFeed.messages.value, roomFeed.older.value, footHeight.value));
  }
}

function forgetKept(): void {
  stopKeeping();

  if (loginOpened !== null) void keptRooms.forget(loginOpened, chatId);
}

// The first message the reader has not read, as the room list last said; null where it says none.
function firstUnread(): ExactMessageId | null {
  return rooms.value.find((room) => room.chatId === chatId)?.firstUnread ?? null;
}

// The room list carries the reader's own read mark, and the room opens at the first message it
// leaves unread; the list is waited for before that place is chosen, so a lazy read does not open the
// room at its end as though everything were read. A room its head says the list never holds has no mark
// there to wait for.
async function roomsSettled(): Promise<void> {
  const settled = (): boolean => roomsStatus.value !== "pending" || headRead.value?.listed === false;

  if (settled()) {
    return;
  }

  await new Promise<void>((settle) => {
    const stop = watch([roomsStatus, headRead], () => {
      if (settled()) {
        stop();
        settle();
      }
    });
  });
}

// The first unread message where it stands out of view with the feed at the room's end; null where
// the room opens at its end.
function firstUnreadOutOfView(): ExactMessageId | null {
  const first = firstUnread();
  const element = scroller();
  const row = first === null ? null : rowOf(rowLine(first));

  if (first === null || element === null) {
    return null;
  }

  // A row the end's page does not hold is further back than the end's view reaches.
  return row === null || row.getBoundingClientRect().top < element.getBoundingClientRect().top ? first : null;
}

// The room opened at its end with its first unread message in the same page: that message is brought
// to the middle of the view where it stands out of view at the end, and the end is left.
function standAtFirstUnread(): void {
  const first = firstUnreadOutOfView();
  const row = first === null ? null : rowOf(rowLine(first));

  if (row !== null) {
    scrollWithin(row, "center");
    bottom()?.release();
  }
}

const { send, pump, restoreOutbox, retry, discard } = useRoomSending({ chatId, roomFeed, outbox, keptOutbox, speaker, typingTeller, mentionSources, passageQuotes, replyTarget, composer, composerFoot, leaving, reachable, administrator, readControl, settle, followMove, quotesReply: (quotes) => quotesReply(quotes), stopQuote: () => stopQuote(), scrollToBottom: () => scrollToBottom(), rowOf: (messageId) => rowOf(messageId), catchUpEnd: () => bottom()?.catchUp() });

// The saved copy put in view at the room's end while the room's read is still on its way.
async function standKept(renderer: Promise<unknown>, answered: () => boolean): Promise<void> {
  if (loginOpened === null) return;

  const [page] = await Promise.all([keptRooms.load(loginOpened, chatId), renderer]);

  if (page === null || answered() || opened.value || scroller() === null || !roomFeed.stand(page)) return;

  keptStood.value = true;
  keptFoot = page.foot;
  readBars();
  await nextTick();
  bottom()?.jump();
}

// The panel scrolls its own body; the container this page fills it with sits inside it.
function scroller(): HTMLElement | null {
  return feedRef.value?.$el?.parentElement ?? null;
}

const { openAt, rowLine, rowOf, jumpToDay, jumpTo, scrollToBottom, followAfterRender, onScroll, startAt, keepFeedStill, fullscreenPlace, bottom, holdEnd, letEndGo } = useRoomScroll({ chatId, island, roomFeed, items, scroller, firstUnreadOutOfView, flashKey, FLASH_MS, scrolledUp, selecting, selected, anchor, stopQuote: () => stopQuote() });

const { startReply, startQuote, stopQuote, quotesReply, sendQuote, rewriteQuote, cancelReply, onEscape } = useRoomQuoting({ island, askFirst, items, replyTarget, composer, selecting, quotingKey, passageQuotes, quoteSource, itemOf, send, removeMessage, editRow, stopSelecting: () => stopSelecting() });

const { pick, startSelecting, stopSelecting, choiceBoxes, chooseAll, copyOne, copyRef, copyBody, copySelected, copyAll } = useRoomChoosing({ chatId, island, title, items, itemKeys, feedRef, scroller, selecting, selected, anchor, quotingKey, itemOf, startAt, keepFeedStill, stopQuote, closeFind: () => closeFind() });

const { finding, findQuery, found, findBox, barGrown, foundAt, findCount, openFind, closeFind, stepFound } = useRoomFindBar({ chatId, island, roomFeed, items, scroller, selecting, stopSelecting, jumpTo, rowLine });

function onDrop(event: DragEvent): void {
  dragging.value = false;
  composer.value?.attach([...(event.dataTransfer?.files ?? [])]);
}

// A run that ended wrote its message and its judgements; the archive is asked again at once,
// and once more a moment later for whatever landed just after.
//
// The first read is what this answers with, and the row standing for the round waits on it: that
// row gives its place up only once the answer is in the feed to take it, so the conversation is
// never short by the row's height in between. Everything after that read — holding the feed at
// the bottom, and the second read — happens once the row has changed hands.
async function settle(): Promise<void> {
  await roomFeed.refresh();

  void follow();
}

async function follow(): Promise<void> {
  await followAfterRender();

  setTimeout(() => void roomFeed.refresh(), 2000);
}

onMounted(async () => {
  const element = scroller();

  // Both boxes, because the end of the feed moves under the reader either way: the conversation
  // grows, or the window the conversation is read through gets shorter. A phone's keyboard does
  // the second — the shell is laid out from what is actually visible. The bars floating over the
  // conversation do it without either box changing size, so they are watched below.
  const content = feedRef.value?.$el;

  if (element !== null && content !== undefined) {
    // A conversation, not a log: a new part is read from its first line, and rises into view, while
    // what stood as the reader came to the end keeps them there however late it sizes itself.
    holdEnd(element, content, {
      away: () => roomFeed.newer.value,
      ...readsFromFirstLine(scroller),
      smooth: () => !opening,
      onAway: (away) => {
        awayFromEnd.value = away;
      },
      // A message is what a reader opens, folds or loads a picture into; one still on its way is not held, as the
      // kept line that takes its place changes it by no doing of the reader's (docs/web.md, 「Scroll anchoring」).
      anchorOf: (target) => (target instanceof Element ? target.closest("[data-row]:not([data-pending])") : null)
    });
    releaseFullscreen = keepPlace(element, fullscreenPlace);
    element.addEventListener("scroll", onScroll, { passive: true });

    const settled = (): void => {
      opening = false;
    };

    for (const kind of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      element.addEventListener(kind, settled, { once: true, passive: true });
    }
  }

  // Whose room this is comes from the bot, and the queue's panel and the header's way into it
  // both hang on the answer, so it is asked for first and not waited on. Behind a hundred
  // messages the ask would otherwise leave the way in missing for as long as the room takes to
  // lay itself out, which on a phone is seconds. A member's screen is told nothing of the bot (docs/web.md,
  // 「Access」), so only the administrator's asks.
  if (administrator.value) {
    void readControl();
  }

  // Where the room opens is settled before it is first drawn (docs/web.md, 「Room screen」): a room its
  // address opens at a message reads the stretch around it first. Any other room asks for its end at
  // once, beside the room list that carries the reader's read mark, and opens at its first unread
  // message in that page where the page holds it, around it where it does not, and at its end where
  // nothing is unread. The markdown renderer and the message reading are fetched beside them, so no row is laid out as plain
  // text first. A message that cannot be read around opens the room at its end.
  const asked = messageOfQuery(route.query.at);
  const endRead = asked === null ? roomFeed.readEnd() : null;
  // The message reading comes with it: a reply drawn as plain text first would shorten when it is read.
  const renderer = loadMarkdownRenderer()
    .then((loaded) => loaded?.loadMessageReader())
    .catch(() => undefined);
  if (endRead !== null) {
    let answered = false;
    const answer = (): void => {
      answered = true;
    };

    void endRead.then(answer, answer);
    void standKept(renderer, () => answered);
  }

  // The opening position is set while the scroll container is unseen, so neither the rows nor the
  // bar's own thumb is seen moving from the top to the place the room opens at. A saved copy in view stays in view.
  const hidden = (on: boolean): void => {
    if (element !== null && !(on && keptStood.value)) {
      element.style.visibility = on ? "hidden" : "";
    }
  };

  let placed = false;
  // A reader who has touched the saved copy is left where they stand.
  const stays = (): boolean => keptStood.value && !opening;

  if (endRead === null) {
    await renderer;
    hidden(true);
    placed = asked !== null && (await openAt(asked, true));
  } else {
    const [end] = await Promise.all([endRead.catch(() => null), roomsSettled(), renderer]);
    const first = firstUnread();

    if (!stays() && first !== null && end?.messages.some((message) => message.messageId === first) !== true) {
      hidden(true);
      placed = await openAt(first, false);
    }
  }

  if (!placed) {
    hidden(true);
    await roomFeed.load(endRead ?? undefined);

    if (!stays()) {
      await scrollToBottom();

      if (asked === null) {
        standAtFirstUnread();
      }
    }
  }

  // The number led to another room, whose screen takes this one's place.
  if (following() !== null && (await following())) {
    return;
  }

  opened.value = true;
  await nextTick();
  hidden(false);
  letGoOfAsked();

  // The room's pins stand beside the room, not in the feed, so they are read beside the feed.
  void readPins();

  if (writable.value) {
    await restoreOutbox();
  }
});

// A message the address comes to name while the room stands — the playing bar pressed in its own
// room — is gone to the way a pressed quote is. An address naming another room is that room's.
watch(
  () => (Number(route.params.chatId) === chatId ? route.query.at : undefined),
  async (at) => {
    const asked = messageOfQuery(at);

    if (asked === null || !opened.value) {
      return;
    }

    await jumpTo(asked);
    letGoOfAsked();
  }
);

// Once gone to, the message is taken off the address, so a reload, a tab the browser restores or a
// step back opens the room as any room opens rather than at a message long since read past.
function letGoOfAsked(): void {
  if (Number(route.params.chatId) === chatId && route.query.at !== undefined) {
    void router.replace({ query: { ...route.query, at: undefined } });
  }
}

// The bars' heights, read whenever either changes size or comes and goes; a reader at the end stays
// at the end as they do, at once, since nothing new has arrived. The top bar's room is its resting
// height alone: the choosing row it grows by lies over the conversation, so the conversation keeps
// its place through choosing, and only what holds to the top steps down by the row. The row stands
// laid out whether choosing or not, and the bar grows by a transform, which changes no size: so
// these are read when the bars truly change size, never frame by frame as choosing opens or closes.
let barSizes: ResizeObserver | null = null;
// The room the saved copy standing on this screen kept for the input bar.
let keptFoot = 0;

watch([headInitial, roomsInitial], () => void nextTick(readBars));

function readBars(): void {
  headHeight.value = Math.ceil((roomNavbar.value?.getBoundingClientRect().height ?? 0));
  chooseHeight.value = chooseRow.value?.getBoundingClientRect().height ?? 0;
  // Until the room's head or the list says whether this reader writes here, the saved copy's bar keeps its room, so
  // the rows do not move as the bar comes.
  const unsaid = shownRoom.value == null && (headInitial.value || roomsInitial.value);

  footHeight.value = Math.ceil(composerFoot.value?.offsetHeight ?? (unsaid ? keptFoot : 0));

  const foot = composerFoot.value;
  const send = foot?.querySelector("form [type='submit']")?.getBoundingClientRect();

  if (foot !== null && foot !== undefined && send !== undefined) {
    wayDownEnd.value = Math.round(foot.getBoundingClientRect().right - send.right);
  }

  void nextTick(() => bottom()?.keep());
}

// The typing band coming and going changes the room under the conversation as a bar does, so a reader at the end stays
// there.
watch(typingBand, () => void nextTick(() => bottom()?.keep()));

onMounted(() => {
  barSizes = new ResizeObserver(readBars);

  watch(
    [roomHead, composerFoot],
    (bars, before) => {
      for (const bar of before ?? []) {
        if (bar !== null && bar !== undefined) {
          barSizes?.unobserve(bar);
        }
      }

      for (const bar of bars) {
        if (bar !== null && bar !== undefined) {
          barSizes?.observe(bar);
        }
      }

      readBars();
    },
    { immediate: true, flush: "post" }
  );
});

onBeforeUnmount(() => {
  // A save still gathering goes as the room is left.
  if (keeping !== null) keepRoom();

  barSizes?.disconnect();
  const element = scroller();

  element?.removeEventListener("scroll", onScroll);
  releaseFullscreen?.();
  releaseFullscreen = null;
  letEndGo();
});

// A message landing in this room is the one thing the room learns of no other way. Its own run
// reads the feed back as it settles and a judgement arrives whole on the stream, but a message
// written into the archive — someone speaking here, or an answer sent from somewhere else — is
// news and nothing more.
//
// The news names the messages, so news is answered by reading those and not the end of
// the room again: a fast room said a hundred rows a minute at the screen for the sake of one. The
// other two causes mean something may have gone unannounced — the stream was down — so they read
// the page first.
useLiveRefresh(
  (cause, events) => {
    void catchUpFeed(cause, events);

    // An act the record kept on a message may have set or taken off its pin, so the room's pins are read again.
    if (events.some((event) => event.type === "message-changed")) void readPins();
  },
  {
    // A message kept, and an act the record kept on one: a reaction, a pin, an edit or a delete.
    on: ["message", "message-changed"],
    where: (event) => event.chatId === chatId,
    everyMs: POLL_INTERVAL_MS
  }
);

// Whether the bot is there decides what this room may do. A round that ended anywhere is the bot
// answering, so that is when it is asked again. It moves only the box a member is not given.
if (administrator.value) {
  useLiveRefresh(() => void readControl(), { on: ROUND_ENDED, everyMs: POLL_INTERVAL_MS });
}

// A room whose record was cleared, here or from another device, holds none of what the screen shows: the feed and the
// pins are read again from nothing.
useLiveRefresh(
  (_cause, events) => {
    if (events.length === 0) return;

    forgetKept();
    void roomFeed.restart();
    void readPins();
  },
  { on: ["room-cleared"], where: (event) => event.chatId === chatId }
);

// The same, for the news of messages. A reader standing back in the room is left where they stand
// either way: what arrives is added at the end, and only a reader already at the end is carried along.
async function catchUpFeed(cause: RefreshCause, events: readonly BotEvent[]): Promise<void> {
  if (cause === "event") {
    await roomFeed.catchUp(events.map((event) => event.messageId ?? null));
  } else {
    await roomFeed.refresh();
    // The end page carries no changed message standing above it.
    await roomFeed.catchUp(events.flatMap((event) => event.type === "message-changed" && event.messageId != null ? [event.messageId] : []));
  }

  await followAfterRender();
}
</script>
