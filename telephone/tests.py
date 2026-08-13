from otree.api import Bot, Submission
from . import Introduction, Prompt, Draw, Guess, Results


class PlayerBot(Bot):
    def play_round(self):
        if self.player.round_number == 1:
            yield Introduction
            yield Submission(Prompt, dict(prompt=f'phrase from P{self.player.id_in_group}'))

        # Draw / Guess only on active pass rounds (2..N)
        n = len(self.group.get_players())
        if 2 <= self.player.round_number <= n:
            if self.player.round_number % 2 == 0:
                # minimal valid PNG data-URL
                tiny_png = (
                    'data:image/png;base64,'
                    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
                )
                yield Submission(Draw, dict(contribution=tiny_png), check_html=False)
            else:
                yield Submission(
                    Guess,
                    dict(contribution=f'guess by P{self.player.id_in_group}'),
                )

        if self.player.round_number == n:
            yield Results
