from otree.api import *
import json


doc = """
Mind & Culture Lab Telestrations: each player writes a prompt, then chains of
drawing and guessing rotate around the group. Groups of 1–8 players.
"""


class C(BaseConstants):
    NAME_IN_URL = 'telephone'
    PLAYERS_PER_GROUP = None  # one group; session size should be 1–8
    NUM_ROUNDS = 8  # max group size; unused rounds are hidden
    MAX_PLAYERS = 8
    MIN_PLAYERS = 1
    DRAW_TIMEOUT_SECONDS = 90  # 90 seconds per drawing
    # 1×1 white PNG — used if the draw page times out with no sketch
    BLANK_DRAWING = (
        'data:image/png;base64,'
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    )


class Subsession(BaseSubsession):
    pass


class Group(BaseGroup):
    pass


class Player(BasePlayer):
    # Round 1: starting phrase. Later rounds unused for this field.
    prompt = models.StringField(
        label='What should the next person draw?',
        blank=False,
    )
    # Round 2+: drawing (data-URL) or guess text for this pass
    contribution = models.LongStringField(blank=True)
    contribution_type = models.StringField(blank=True)  # 'drawing' | 'guess'


# ── helpers ──────────────────────────────────────────────────────────


def group_size(player: Player) -> int:
    return len(player.group.get_players())


def pass_step(player: Player) -> int:
    """1-based pass index after the prompt (round 2 → 1)."""
    return player.round_number - 1


def chain_starter_id(player: Player) -> int:
    """id_in_group of the player whose chain this player works on this round."""
    n = group_size(player)
    t = pass_step(player)
    # starter = ((p - 1 - t) mod N) + 1
    return ((player.id_in_group - 1 - t) % n) + 1


def contributor_id(starter_id: int, step: int, n: int) -> int:
    """Player who contributes to starter's chain at pass step t (1-based)."""
    return ((starter_id - 1 + step) % n) + 1


def in_active_pass(player: Player) -> bool:
    n = group_size(player)
    return 2 <= player.round_number <= n


def is_draw_round(player: Player) -> bool:
    return in_active_pass(player) and player.round_number % 2 == 0


def is_guess_round(player: Player) -> bool:
    return in_active_pass(player) and player.round_number % 2 == 1


def prior_payload(player: Player):
    """
    Content the current player should see for this pass.
    Returns dict: {type: 'text'|'drawing', content: str, label: str}
    """
    n = group_size(player)
    t = pass_step(player)
    starter = chain_starter_id(player)
    starter_player = player.group.get_player_by_id(starter)

    if t == 1:
        # first pass: draw the starter's prompt (from round 1)
        p1 = starter_player.in_round(1)
        return {
            'type': 'text',
            'content': p1.prompt,
            'label': 'Draw this:',
        }

    # later pass: see previous contributor's work on this chain
    prev_id = contributor_id(starter, t - 1, n)
    prev_player = player.group.get_player_by_id(prev_id).in_round(player.round_number - 1)
    ctype = prev_player.contribution_type
    if ctype == 'drawing':
        return {
            'type': 'drawing',
            'content': prev_player.contribution,
            'label': 'What is this a drawing of?',
        }
    return {
        'type': 'text',
        'content': prev_player.contribution,
        'label': 'Draw this:',
    }


def build_chain(starter: Player) -> list:
    """Full reveal timeline for one starter (uses round-1 player object)."""
    starter = starter.in_round(1)
    n = group_size(starter)
    chain = [
        {
            'step': 0,
            'kind': 'prompt',
            'author': starter.id_in_group,
            'content': starter.prompt,
        }
    ]
    for t in range(1, n):
        author_id = contributor_id(starter.id_in_group, t, n)
        author = starter.group.get_player_by_id(author_id).in_round(t + 1)
        chain.append(
            {
                'step': t,
                'kind': author.contribution_type or (
                    'drawing' if (t + 1) % 2 == 0 else 'guess'
                ),
                'author': author_id,
                'content': author.contribution or '',
            }
        )
    return chain


# ── pages ────────────────────────────────────────────────────────────


class Introduction(Page):
    @staticmethod
    def is_displayed(player: Player):
        return player.round_number == 1


class Prompt(Page):
    form_model = 'player'
    form_fields = ['prompt']

    @staticmethod
    def is_displayed(player: Player):
        return player.round_number == 1

    @staticmethod
    def vars_for_template(player: Player):
        return dict(n_players=group_size(player))


class PromptWait(WaitPage):
    title_text = 'Waiting for your group'
    body_text = 'Hang tight while everyone finishes their starting phrases.'

    @staticmethod
    def is_displayed(player: Player):
        return player.round_number == 1


class Draw(Page):
    form_model = 'player'
    form_fields = ['contribution']
    timeout_seconds = C.DRAW_TIMEOUT_SECONDS
    timer_text = 'Time left:'

    @staticmethod
    def is_displayed(player: Player):
        return is_draw_round(player)

    @staticmethod
    def vars_for_template(player: Player):
        prior = prior_payload(player)
        return dict(
            prior=prior,
            starter_id=chain_starter_id(player),
            step=pass_step(player),
            draw_seconds=C.DRAW_TIMEOUT_SECONDS,
        )

    @staticmethod
    def error_message(player: Player, values):
        c = values.get('contribution') or ''
        if not c.startswith('data:image'):
            return 'Please draw something before continuing.'

    @staticmethod
    def before_next_page(player: Player, timeout_happened):
        player.contribution_type = 'drawing'
        c = player.contribution or ''
        if not c.startswith('data:image'):
            player.contribution = C.BLANK_DRAWING


class Guess(Page):
    form_model = 'player'
    form_fields = ['contribution']

    @staticmethod
    def is_displayed(player: Player):
        return is_guess_round(player)

    @staticmethod
    def vars_for_template(player: Player):
        prior = prior_payload(player)
        return dict(
            prior=prior,
            starter_id=chain_starter_id(player),
            step=pass_step(player),
        )

    @staticmethod
    def error_message(player: Player, values):
        c = (values.get('contribution') or '').strip()
        if not c:
            return 'Please enter a guess.'

    @staticmethod
    def before_next_page(player: Player, timeout_happened):
        player.contribution_type = 'guess'
        player.contribution = (player.contribution or '').strip()


class PassWait(WaitPage):
    title_text = 'Waiting for your group'
    body_text = 'Nice work — waiting for everyone else to finish this pass.'

    @staticmethod
    def is_displayed(player: Player):
        return in_active_pass(player)


class Results(Page):
    @staticmethod
    def is_displayed(player: Player):
        return player.round_number == group_size(player)

    @staticmethod
    def vars_for_template(player: Player):
        # Show every chain in the group (fun group reveal)
        chains = []
        for p in player.group.get_players():
            if p.round_number != 1:
                p = p.in_round(1)
            chains.append(
                {
                    'starter_id': p.id_in_group,
                    'steps': build_chain(p),
                }
            )
        return dict(chains=chains, my_id=player.in_round(1).id_in_group)


page_sequence = [
    Introduction,
    Prompt,
    PromptWait,
    Draw,
    Guess,
    PassWait,
    Results,
]
